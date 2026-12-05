-- Observership data retention (owner's decision, 2026-12-05), stated in the
-- privacy notice:
--   * CV: deleted 12 months after the final decision (declined, offer
--     declined, withdrawn or completed).
--   * Application: deleted 12 months after a decline or withdrawal; kept
--     5 years after a completed placement as a program record.
--   * Certificate verification records: kept while the certificate is valid
--     (application_id becomes null when the application goes).
--   * Housekeeping: CVs never attached to an application go after 25 hours
--     (as scripts/purge-observership-drafts.mjs);
--     expired guest sessions, used or expired email links, unused guest
--     addresses (30 days) and old rate-limit windows are removed.
--
-- Storage files cannot be deleted with SQL (storage.protect_objects_delete,
-- and a row delete would leave the file behind), so the job asks the Storage
-- API to delete them through pg_net, using a service key kept in Vault. A
-- document row is removed only once its file is gone, so a failed request is
-- simply retried the next day. The schedule itself is in
-- 20261205160100_observership_retention_schedule.sql.
--
-- Rollback: select cron.unschedule('observership-retention'); drop function
-- public.observership_purge(); the cv_id change is harmless to keep.

-- A completed placement's record outlives its CV.
alter table public.observership_applications alter column cv_id drop not null;
alter table public.observership_applications
  drop constraint observership_applications_cv_id_fkey,
  add constraint observership_applications_cv_id_fkey
    foreign key (cv_id) references public.observership_documents(id) on delete set null;

create or replace function public.observership_purge() returns jsonb
language plpgsql set search_path = '' as $$
declare
  storage_url text;
  storage_key text;
  doc record;
  files_requested integer := 0;
  documents_removed integer := 0;
  applications_removed integer := 0;
begin
  select decrypted_secret into storage_url from vault.decrypted_secrets where name = 'observership_storage_url';
  select decrypted_secret into storage_key from vault.decrypted_secrets where name = 'observership_storage_key';

  -- 1. CVs that are due: decided more than 12 months ago, or never attached.
  for doc in
    with decided as (
      select e.application_id, max(e.created_at) as decided_at
      from public.observership_events e
      where e.action in ('decline', 'decline_offer', 'withdraw', 'complete')
      group by e.application_id
    )
    select d.id, d.object_key,
      exists (select 1 from storage.objects o where o.bucket_id = 'sst-observership-cv' and o.name = d.object_key) as has_file
    from public.observership_documents d
    left join public.observership_applications a on a.cv_id = d.id
    left join decided on decided.application_id = a.id
    where (a.id is null and d.created_at < now() - interval '25 hours')
       or (a.status in ('declined', 'withdrawn', 'completed') and decided.decided_at < now() - interval '12 months')
  loop
    if doc.has_file then
      if storage_url is not null and storage_key is not null then
        perform net.http_delete(
          url := storage_url || '/storage/v1/object/sst-observership-cv/' || doc.object_key,
          headers := jsonb_build_object('authorization', 'Bearer ' || storage_key, 'apikey', storage_key)
        );
        files_requested := files_requested + 1;
      end if;
    else
      delete from public.observership_documents where id = doc.id;
      documents_removed := documents_removed + 1;
    end if;
  end loop;

  -- 2. Applications past their period. Certificates stay (application_id set null);
  --    events go with the application; the CV, now unattached, is handled above.
  with decided as (
    select e.application_id, max(e.created_at) as decided_at
    from public.observership_events e
    where e.action in ('decline', 'decline_offer', 'withdraw', 'complete')
    group by e.application_id
  ), removed as (
    delete from public.observership_applications a
    using decided
    where decided.application_id = a.id
      and ((a.status in ('declined', 'withdrawn') and decided.decided_at < now() - interval '12 months')
        or (a.status = 'completed' and decided.decided_at < now() - interval '5 years'))
    returning 1
  )
  select count(*) into applications_removed from removed;

  -- 3. Housekeeping.
  delete from public.observership_guest_sessions where expires_at < now();
  delete from public.observership_access_links where used_at is not null or created_at < now() - interval '1 day';
  delete from public.observership_guests g
  where g.created_at < now() - interval '30 days'
    and not exists (select 1 from public.observership_applications a where a.guest_id = g.id)
    and not exists (select 1 from public.observership_guest_sessions s where s.guest_id = g.id);
  delete from public.observership_verification_limits where window_started < now() - interval '1 day';

  return jsonb_build_object('files_requested', files_requested, 'documents_removed', documents_removed,
    'applications_removed', applications_removed, 'storage_configured', storage_url is not null and storage_key is not null);
end;
$$;

revoke all on function public.observership_purge() from public, anon, authenticated, service_role;
