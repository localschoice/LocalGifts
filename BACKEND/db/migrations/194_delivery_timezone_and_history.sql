-- ============================================================
-- Migration: 194_delivery_timezone_and_history
-- LocalGifts 1.0 brief, section 8 (Delivery): "Store the scheduled time and time zone reliably" and "Store delivery status and audit records";
-- admin must be able to "audit modified or cancelled deliveries".
--
--   lg_checkout_intents.scheduled_timezone / gift_instances.scheduled_timezone
--       the IANA time zone the buyer scheduled in (today always 'Europe/Amsterdam', the picker's zone). `scheduled_at` stays a UTC instant;
--       this records which wall-clock zone it was chosen in, so the time can always be shown the way the buyer picked it.
--   gift_schedule_history
--       was "reschedules only" (new_scheduled_at NOT NULL, the buyer as the only actor). It now also records CANCELLATIONS, and who did it
--       (customer / admin / system), so a cancelled or modified delivery has a full audit trail.
--
-- Purely additive and safe to re-run. Existing rows keep working (event defaults to 'rescheduled', actor to 'customer').
-- ============================================================

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS scheduled_timezone text;
ALTER TABLE gift_instances      ADD COLUMN IF NOT EXISTS scheduled_timezone text;

ALTER TABLE gift_schedule_history ALTER COLUMN new_scheduled_at DROP NOT NULL; -- a cancellation has no new time
ALTER TABLE gift_schedule_history
  ADD COLUMN IF NOT EXISTS event text NOT NULL DEFAULT 'rescheduled',
  ADD COLUMN IF NOT EXISTS actor_type text NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS changed_by_admin uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_schedule_history_event_check') THEN
    ALTER TABLE gift_schedule_history ADD CONSTRAINT gift_schedule_history_event_check CHECK (event IN ('rescheduled', 'cancelled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_schedule_history_actor_check') THEN
    ALTER TABLE gift_schedule_history ADD CONSTRAINT gift_schedule_history_actor_check CHECK (actor_type IN ('customer', 'admin', 'system'));
  END IF;
END $$;
