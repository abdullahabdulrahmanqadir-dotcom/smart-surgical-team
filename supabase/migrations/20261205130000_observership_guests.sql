-- Guest access is limited to the observership. Existing member applications retain their owners.
create table public.observership_guests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table public.observership_access_links (
  token_hash text primary key,
  guest_id uuid not null references public.observership_guests on delete cascade,
  destination text not null check (destination in ('apply','my-application')),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index observership_access_link_rate on public.observership_access_links(guest_id, created_at desc);

create table public.observership_guest_sessions (
  token_hash text primary key,
  guest_id uuid not null references public.observership_guests on delete cascade,
  expires_at timestamptz not null default (now() + interval '12 hours')
);

alter table public.observership_applications alter column account_id drop not null;
alter table public.observership_applications
  add column guest_id uuid references public.observership_guests on delete cascade,
  add constraint observership_application_one_owner check (num_nonnulls(account_id, guest_id) = 1);
create index observership_guest_applications on public.observership_applications(guest_id, created_at desc);
create unique index observership_one_active_guest_application on public.observership_applications(guest_id)
  where guest_id is not null and status not in ('declined','withdrawn','completed');

alter table public.observership_documents
  add column guest_id uuid references public.observership_guests on delete set null,
  add constraint observership_document_one_owner check (num_nonnulls(account_id, guest_id) <= 1);
create index observership_guest_documents on public.observership_documents(guest_id, created_at);
alter table public.observership_events
  add column guest_actor uuid references public.observership_guests on delete set null;

alter table public.observership_guests enable row level security;
alter table public.observership_access_links enable row level security;
alter table public.observership_guest_sessions enable row level security;
revoke all on public.observership_guests, public.observership_access_links, public.observership_guest_sessions
  from public, anon, authenticated;
grant select, insert, update, delete on public.observership_guests, public.observership_access_links, public.observership_guest_sessions
  to service_role;

-- The account row serializes requests for an address, including concurrent sends.
create function public.observership_create_access_link(address text, digest text, next_page text) returns boolean
language plpgsql set search_path = '' as $$
declare owner_id uuid;
begin
  insert into public.observership_guests(email) values (address) on conflict (email) do nothing;
  select id into owner_id from public.observership_guests where email = address for update;
  if (select count(*) from public.observership_access_links
      where guest_id = owner_id and created_at > now() - interval '1 hour') >= 4
    or exists (select 1 from public.observership_access_links
      where guest_id = owner_id and created_at > now() - interval '45 seconds') then
    return false;
  end if;
  insert into public.observership_access_links(token_hash, guest_id, destination)
    values (digest, owner_id, next_page);
  return true;
end
$$;

create function public.observership_redeem_access_link(digest text, session_digest text) returns text
language plpgsql set search_path = '' as $$
declare link public.observership_access_links;
begin
  update public.observership_access_links set used_at = now()
    where token_hash = digest and used_at is null and created_at > now() - interval '30 minutes'
    returning * into link;
  if not found then return null; end if;
  insert into public.observership_guest_sessions(token_hash, guest_id) values (session_digest, link.guest_id);
  return link.destination;
end
$$;

create function public.observership_guest_identity(digest text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', guest.id, 'email', guest.email)
  from public.observership_guest_sessions session
  join public.observership_guests guest on guest.id = session.guest_id
  where session.token_hash = digest and session.expires_at > now();
$$;

create function public.observership_reserve_guest_cv(owner_id uuid, document_id uuid, storage_key text, content_type text)
returns void language plpgsql set search_path = '' as $$
begin
  if not (select accepting from public.observership_settings for update) then
    raise exception 'admissions_paused' using errcode = 'P0001';
  end if;
  if (select count(*) from public.observership_documents
      where guest_id = owner_id and created_at > now() - interval '1 hour') >= 8 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.observership_documents(id, guest_id, object_key, media_type)
    values (document_id, owner_id, storage_key, content_type);
end
$$;

create function public.observership_submit_guest(
  owner_id uuid, application_locale text, form jsonb, document_id uuid, declaration text
) returns uuid
language plpgsql set search_path = '' as $$
declare
  application_id uuid;
  address text;
begin
  if not (select accepting from public.observership_settings for update) then
    raise exception 'admissions_paused' using errcode = 'P0001';
  end if;
  select id into application_id from public.observership_applications where cv_id = document_id and guest_id = owner_id;
  if found then return application_id; end if;
  select email into address from public.observership_guests where id = owner_id;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.observership_applications
    where lower(email) = address and status not in ('declined','withdrawn','completed')) then
    raise exception 'already_exists' using errcode = 'P0001';
  end if;
  perform 1 from public.observership_documents where id = document_id and guest_id = owner_id
    and ready and created_at > now() - interval '1 day' for update;
  if not found then raise exception 'cv_required' using errcode = 'P0001'; end if;
  insert into public.observership_applications(guest_id, cv_id, email, locale, applicant, declaration_version)
    values (owner_id, document_id, address, application_locale, form, declaration) returning id into application_id;
  insert into public.observership_events(application_id, guest_actor, action) values (application_id, owner_id, 'submitted');
  return application_id;
end
$$;


drop function public.observership_transition(uuid,uuid,text,jsonb);
create function public.observership_transition(
  application_id uuid, actor_id uuid, action_name text, payload jsonb, guest_actor_id uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  app public.observership_applications;
  supervisor public.observership_supervisors;
  next_status text;
  event_id uuid;
  capacity integer;
  should_notify boolean := true;
begin
  select max_concurrent into capacity from public.observership_settings for update;
  select * into app from public.observership_applications where id = application_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;

  if action_name in ('accept','decline_offer','withdraw') then
    if not coalesce(
      (app.account_id = actor_id and guest_actor_id is null)
      or (app.guest_id = guest_actor_id and actor_id is null), false
    ) then raise exception 'not_found' using errcode = 'P0001'; end if;
  else
    if guest_actor_id is not null then raise exception 'not_found' using errcode = 'P0001'; end if;
    select * into supervisor from public.observership_supervisors where account_id = actor_id for key share;
    if not found or (app.supervisor_id is not null and app.supervisor_id <> actor_id) then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
    if app.supervisor_id is null and action_name <> 'review' then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
  end if;

  next_status := case
    when action_name = 'review' and (app.status = 'submitted'
      or (app.status = 'offered' and (app.offer->>'expiresAt')::timestamptz <= now())) then 'review'
    when action_name = 'interview' and app.status in ('review','interview','waitlisted') then 'interview'
    when action_name = 'waitlist' and app.status in ('review','interview','waitlisted') then 'waitlisted'
    when action_name = 'decline' and app.status in ('review','interview','waitlisted') then 'declined'
    when action_name = 'offer' and app.status in ('interview','waitlisted') and app.interview is not null then 'offered'
    when action_name = 'accept' and app.status = 'offered' and (app.offer->>'expiresAt')::timestamptz > now() then 'accepted'
    when action_name = 'decline_offer' and app.status = 'offered' then 'declined'
    when action_name = 'withdraw' and app.status in ('submitted','review','interview','waitlisted','offered','accepted') then 'withdrawn'
    when action_name = 'clear' and app.status = 'accepted' then 'accepted'
    when action_name = 'complete' and app.status = 'accepted' and app.cleared_at is not null
      and (app.offer->>'endDate')::date <= (now() at time zone 'Asia/Baghdad')::date then 'completed'
    when action_name in ('issue','revoke') and app.status = 'completed' then 'completed'
  end;
  if next_status is null then raise exception 'invalid_transition' using errcode = 'P0001'; end if;

  if action_name = 'offer' then
    if payload->>'interviewComplete' is distinct from 'on' or (app.interview->>'at')::timestamptz > now()
      or (payload->>'expiresAt')::timestamptz <= now()
      or (payload->>'expiresAt')::timestamptz > ((payload->>'startDate')::date + 1)::timestamp at time zone 'Asia/Baghdad'
      or (payload->>'startDate')::date < (now() at time zone 'Asia/Baghdad')::date
      or (payload->>'endDate')::date < (payload->>'startDate')::date + interval '3 months'
      or (payload->>'endDate')::date > (payload->>'startDate')::date + interval '6 months' then
      raise exception 'invalid_offer' using errcode = 'P0001';
    end if;
    if exists (
      select 1
      from generate_series((payload->>'startDate')::date, (payload->>'endDate')::date, interval '1 day') as placement(day)
      where (select count(*) from public.observership_applications other
        where other.id <> app.id
          and (other.status = 'accepted' or (other.status = 'offered' and (other.offer->>'expiresAt')::timestamptz > now()))
          and placement.day::date between (other.offer->>'startDate')::date and (other.offer->>'endDate')::date) >= capacity
    ) then raise exception 'at_capacity' using errcode = 'P0001'; end if;
    payload := payload || jsonb_build_object('supervisor', supervisor.display_name, 'supervisorTitle', supervisor.display_title);
  end if;

  if action_name = 'issue' then
    insert into public.observership_certificates(application_id, signed_by, snapshot)
    values (app.id, actor_id, jsonb_build_object(
      'name', payload->>'name', 'unit', app.offer->>'unit', 'startDate', app.offer->>'startDate',
      'endDate', app.offer->>'endDate', 'supervisor', supervisor.display_name, 'supervisorTitle', supervisor.display_title));
  elsif action_name = 'revoke' then
    update public.observership_certificates set revoked_at = now(), revocation_reason = payload->>'reason'
      where observership_certificates.application_id = app.id and revoked_at is null;
    if not found then raise exception 'invalid_transition' using errcode = 'P0001'; end if;
  end if;

  update public.observership_applications set status = next_status,
    supervisor_id = case when action_name = 'review' then actor_id else app.supervisor_id end,
    interview = case when action_name = 'interview' then payload else app.interview end,
    offer = case when action_name = 'offer' then payload when action_name = 'review' then null else app.offer end,
    cleared_at = case when action_name = 'clear' then now() else app.cleared_at end,
    completion = case when action_name = 'complete' then payload->>'evidence' else app.completion end,
    updated_at = now()
  where id = app.id;
  should_notify := action_name not in ('review','clear','complete');
  insert into public.observership_events(application_id, actor, guest_actor, action, notify)
    values (app.id, actor_id, guest_actor_id, action_name, should_notify) returning id into event_id;
  return event_id;
end
$$;

-- Existing callers continue passing the original four parameters.
revoke all on function public.observership_transition(uuid,uuid,text,jsonb,uuid),
  public.observership_create_access_link(text,text,text), public.observership_redeem_access_link(text,text),
  public.observership_guest_identity(text), public.observership_reserve_guest_cv(uuid,uuid,text,text),
  public.observership_submit_guest(uuid,text,jsonb,uuid,text) from public, anon, authenticated;
grant execute on function public.observership_transition(uuid,uuid,text,jsonb,uuid),
  public.observership_create_access_link(text,text,text), public.observership_redeem_access_link(text,text),
  public.observership_guest_identity(text), public.observership_reserve_guest_cv(uuid,uuid,text,text),
  public.observership_submit_guest(uuid,text,jsonb,uuid,text) to service_role;


create or replace function public.observership_submit(
  applicant_id uuid, applicant_email text, application_locale text,
  form jsonb, document_id uuid, declaration text
) returns uuid
language plpgsql set search_path = '' as $$
declare
  application_id uuid;
begin
  if not (select accepting from public.observership_settings for update) then
    raise exception 'admissions_paused' using errcode = 'P0001';
  end if;
  select id into application_id from public.observership_applications where cv_id = document_id and account_id = applicant_id;
  if found then return application_id; end if;
  if exists (select 1 from public.observership_applications
    where lower(email) = lower(applicant_email) and status not in ('declined','withdrawn','completed')) then
    raise exception 'already_exists' using errcode = 'P0001';
  end if;
  perform 1 from public.observership_documents where id = document_id and account_id = applicant_id
    and ready and created_at > now() - interval '1 day' for update;
  if not found then raise exception 'cv_required' using errcode = 'P0001'; end if;
  insert into public.observership_applications(account_id, cv_id, email, locale, applicant, declaration_version)
    values (applicant_id, document_id, applicant_email, application_locale, form, declaration)
    returning id into application_id;
  insert into public.observership_events(application_id, actor, action) values (application_id, applicant_id, 'submitted');
  return application_id;
end
$$;
