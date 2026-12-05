-- Dormant until the Worker enables the feature and a supervisor opens admissions.
create table public.observership_settings (
  singleton boolean primary key default true check (singleton),
  accepting boolean not null default false,
  max_concurrent integer not null default 1 check (max_concurrent between 1 and 50)
);
insert into public.observership_settings default values;

create table public.observership_supervisors (
  account_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  display_title text not null check (char_length(display_title) between 1 and 120)
);

create table public.observership_documents (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references auth.users(id) on delete set null,
  object_key text not null unique,
  media_type text not null,
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create index observership_documents_account on public.observership_documents(account_id, created_at);

create table public.observership_applications (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  supervisor_id uuid references public.observership_supervisors(account_id) on delete set null,
  cv_id uuid not null unique references public.observership_documents(id),
  email text not null,
  locale text not null check (locale in ('en', 'ar')),
  applicant jsonb not null,
  declaration_version text not null,
  status text not null default 'submitted' check (status in
    ('submitted','review','interview','waitlisted','offered','accepted','declined','withdrawn','completed')),
  interview jsonb,
  offer jsonb,
  cleared_at timestamptz,
  completion text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index observership_one_active_application on public.observership_applications(account_id)
  where status not in ('declined','withdrawn','completed');
create index observership_supervisor_queue on public.observership_applications(supervisor_id, created_at desc);

create table public.observership_certificates (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.observership_applications(id) on delete cascade,
  code uuid not null unique default gen_random_uuid(),
  snapshot jsonb not null,
  signed_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  revocation_reason text
);
create unique index observership_one_valid_certificate on public.observership_certificates(application_id)
  where revoked_at is null;

create table public.observership_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.observership_applications(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  notify boolean not null default true,
  sent_at timestamptz,
  attempted_at timestamptz,
  created_at timestamptz not null default now()
);
create index observership_events_application on public.observership_events(application_id, created_at desc);

create table public.observership_verification_limits (
  fingerprint text primary key,
  window_started timestamptz not null,
  requests integer not null
);

alter table public.observership_settings enable row level security;
alter table public.observership_supervisors enable row level security;
alter table public.observership_documents enable row level security;
alter table public.observership_applications enable row level security;
alter table public.observership_certificates enable row level security;
alter table public.observership_events enable row level security;
alter table public.observership_verification_limits enable row level security;
revoke all on public.observership_settings, public.observership_supervisors, public.observership_documents,
  public.observership_applications, public.observership_certificates, public.observership_events,
  public.observership_verification_limits from public, anon, authenticated;
grant select, insert, update, delete on public.observership_settings, public.observership_supervisors,
  public.observership_documents, public.observership_applications, public.observership_certificates,
  public.observership_events, public.observership_verification_limits to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sst-observership-cv', 'sst-observership-cv', false, 10485760,
  array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create function public.observership_submit(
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

create function public.observership_transition(
  application_id uuid, actor_id uuid, action_name text, payload jsonb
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
    if app.account_id is distinct from actor_id then raise exception 'not_found' using errcode = 'P0001'; end if;
  else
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
  insert into public.observership_events(application_id, actor, action, notify)
    values (app.id, actor_id, action_name, should_notify) returning id into event_id;
  return event_id;
end
$$;

create function public.observership_verification_allowed(key text) returns boolean
language plpgsql set search_path = '' as $$
declare attempts integer;
begin
  delete from public.observership_verification_limits where window_started < now() - interval '1 hour';
  insert into public.observership_verification_limits as limits(fingerprint, window_started, requests)
    values (key, now(), 1)
  on conflict (fingerprint) do update set
    requests = case when limits.window_started < now() - interval '10 minutes' then 1 else limits.requests + 1 end,
    window_started = case when limits.window_started < now() - interval '10 minutes' then now() else limits.window_started end
  returning requests into attempts;
  return attempts <= 30;
end
$$;

revoke all on function public.observership_submit(uuid,text,text,jsonb,uuid,text),
  public.observership_transition(uuid,uuid,text,jsonb), public.observership_verification_allowed(text)
  from public, anon, authenticated;
grant execute on function public.observership_submit(uuid,text,text,jsonb,uuid,text),
  public.observership_transition(uuid,uuid,text,jsonb), public.observership_verification_allowed(text)
  to service_role;

create function public.observership_reserve_cv(actor_id uuid, document_id uuid, storage_key text, content_type text)
returns void language plpgsql set search_path = '' as $$
begin
  if not (select accepting from public.observership_settings for update) then
    raise exception 'admissions_paused' using errcode = 'P0001';
  end if;
  if (select count(*) from public.observership_documents
      where account_id = actor_id and created_at > now() - interval '1 hour') >= 8 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.observership_documents(id, account_id, object_key, media_type)
    values (document_id, actor_id, storage_key, content_type);
end
$$;
revoke all on function public.observership_reserve_cv(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.observership_reserve_cv(uuid,uuid,text,text) to service_role;
