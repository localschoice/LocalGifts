-- 257_pg_cron_five_minute_jobs.sql
-- Five-minute background trigger (30 Nov 2026). Vercel Cron on this project can only run once a day, so scheduled Gift delivery
-- ("Gepland" with a date and time), business update digests and pending-refund checks ran only at 04:00 UTC. Supabase pg_cron now calls
-- the backend's existing cron endpoint every 5 minutes through pg_net. The daily Vercel cron for the same path stays as a fallback.
--
-- The endpoint checks `Authorization: Bearer <DB_CRON_SECRET>` (middleware/requireCronSecret.js). The secret is kept in Supabase Vault
-- (name 'lg_cron_secret'), never in this file: replace __DB_CRON_SECRET__ below with the value of the backend's DB_CRON_SECRET env var
-- before running. Safe to re-run (updates the secret and the job in place).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'lg_cron_secret') THEN
    PERFORM vault.update_secret((SELECT id FROM vault.secrets WHERE name = 'lg_cron_secret'), '__DB_CRON_SECRET__');
  ELSE
    PERFORM vault.create_secret('__DB_CRON_SECRET__', 'lg_cron_secret', 'Bearer secret for /api/cron/* (backend env DB_CRON_SECRET)');
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lg-five-minute-jobs') THEN
    PERFORM cron.unschedule('lg-five-minute-jobs');
  END IF;
END $$;

SELECT cron.schedule(
  'lg-five-minute-jobs',
  '*/5 * * * *',
  $job$
  SELECT net.http_get(
    url := 'https://locals-choice-backend.vercel.app/api/cron/lg-scheduled-delivery',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'lg_cron_secret')
    ),
    timeout_milliseconds := 25000
  );
  $job$
);

-- Check afterwards:
--   SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'lg-five-minute-jobs';
--   SELECT status, return_message, start_time FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
--   SELECT status_code, created FROM net._http_response ORDER BY created DESC LIMIT 5;   -- 200 once the backend with DB_CRON_SECRET is deployed
