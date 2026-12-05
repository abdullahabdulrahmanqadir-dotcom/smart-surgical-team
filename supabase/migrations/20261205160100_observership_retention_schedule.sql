-- Runs public.observership_purge() once a day (02:17 UTC, 05:17 in Sulaymaniyah).
-- pg_cron and pg_net are free Supabase extensions. Kept apart from
-- 20261205160000 so the local PGlite tests can load the purge function.
--
-- One-off, NOT in this file (it holds a secret), run once per project:
--   select vault.create_secret('<project url>', 'observership_storage_url');
--   select vault.create_secret('<service role key>', 'observership_storage_key');
-- Without them the job still removes database rows but leaves CV files.
--
-- Rollback: select cron.unschedule('observership-retention');

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('observership-retention', '17 2 * * *', 'select public.observership_purge()');
