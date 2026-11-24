-- ============================================================
-- supabase-cron-scheduled-delivery.sql
-- Runs the scheduled-gift delivery job every 5 minutes from Supabase (pg_cron + pg_net), because Vercel's free plan only allows
-- cron jobs once a day. It calls the existing backend route; no application code changes. The job claims each due gift before
-- sending, so overlapping runs can never send a gift twice.
--
-- Run in the Supabase SQL editor, one step at a time.
-- Before step 2, replace CRON_SECRET (in the Authorization header below) with the CRON_SECRET value set in the locals-choice-backend Vercel project (never commit the real value). Needs the pg_cron and pg_net extensions (Database -> Extensions).
-- ============================================================

-- ─── 1. Extensions (skip if already enabled) ────────────────────────────────
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ─── 2. Create the schedule (runs every 5 minutes) ──────────────────────────
-- Re-running this replaces the job with the same name instead of creating a second one.
select cron.schedule(
  'lg-scheduled-delivery-every-5-min',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://locals-choice-backend.vercel.app/api/cron/lg-scheduled-delivery',
    headers := jsonb_build_object('Authorization', 'Bearer CRON_SECRET'),
    timeout_milliseconds := 25000
  );
  $$
);

-- ─── 3. Check it is registered ──────────────────────────────────────────────
select jobid, jobname, schedule, active from cron.job;

-- ─── 4. After about 5 minutes: did it work? ─────────────────────────────────
-- Expect status_code 200 and content containing "status":"ok","job":"lg-scheduled-delivery".
-- 401 = wrong secret. 500 "CRON_SECRET is not configured" = the secret is not set on the backend project.
select status_code, content, created
from net._http_response
order by created desc
limit 5;

-- Run history of the job itself:
select status, return_message, start_time
from cron.job_run_details
order by start_time desc
limit 5;

-- ─── To stop or change it later ─────────────────────────────────────────────
-- select cron.unschedule('lg-scheduled-delivery-every-5-min');
