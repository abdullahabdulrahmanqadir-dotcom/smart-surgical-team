-- Observership phase 1 (2026-12-05). Additive; apply after 20261205130000.
--
-- 1. One program supervisor: any listed supervisor can act on any application.
--    There is no claim step, and supervisor_id now records who last acted.
-- 2. An issued certificate outlives the applicant's account, so the
--    verification link keeps answering after an account deletion. The snapshot
--    already holds everything verification shows.
-- 3. Opening and pausing admissions records who did it and when.

alter table public.observership_certificates alter column application_id drop not null;
alter table public.observership_certificates drop constraint observership_certificates_application_id_fkey;
alter table public.observership_certificates add constraint observership_certificates_application_id_fkey
  foreign key (application_id) references public.observership_applications(id) on delete set null;

alter table public.observership_settings
  add column updated_at timestamptz,
  add column updated_by uuid references auth.users(id) on delete set null;

create or replace function public.observership_transition(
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
    if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  end if;

  next_status := case
    when action_name = 'review' and (app.status = 'submitted'
      or (app.status = 'offered' and (app.offer->>'expiresAt')::timestamptz <= now())) then 'review'
    when action_name = 'interview' and app.status in ('submitted','review','interview','waitlisted') then 'interview'
    when action_name = 'waitlist' and app.status in ('submitted','review','interview') then 'waitlisted'
    when action_name = 'decline' and app.status in ('submitted','review','interview','waitlisted') then 'declined'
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
    supervisor_id = case when supervisor.account_id is not null then actor_id else app.supervisor_id end,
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

-- create or replace keeps the grants from 20261205130000; restate them so this
-- file is correct on its own.
revoke all on function public.observership_transition(uuid,uuid,text,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.observership_transition(uuid,uuid,text,jsonb,uuid) to service_role;
