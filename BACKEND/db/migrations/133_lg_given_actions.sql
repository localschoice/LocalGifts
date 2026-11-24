-- ============================================================
-- Migration: 133_lg_given_actions
-- TASK 28 — Given (sent/scheduled) + customer-initiated resend/correct/
-- reschedule/cancel.
--
-- Two additive changes:
--
-- 1. `gift_instances.schedule_cancelled_at timestamptz` — the cancel-
--    scheduled-delivery mechanism (spec §9/§20.4). Confirmed by reading
--    both the spec and the real schema (TASK 17/21's own earlier
--    investigation, restated here): cancelling a scheduled delivery must
--    NOT set `status = 'cancelled'` (that value is reserved for admin-only
--    invalidation) and must NOT touch `scheduled_at` (§9's own copy: "the
--    Gift stays in Given and can be sent later," i.e. the original time is
--    still meaningful if the sender reschedules without picking a new
--    one). A nullable marker column, independent of both `status` and
--    `scheduled_at`, is the smallest change that satisfies both
--    constraints:
--      - `status` stays 'scheduled' throughout a cancel — the cron
--        (jobs/lgScheduledDelivery.js via getDueScheduledInstances()) is
--        made to additionally require `schedule_cancelled_at IS NULL`
--        (see services/lg.delivery.service.js), so a cancelled-but-still-
--        'scheduled' row is correctly skipped without any state-machine
--        change.
--      - Rescheduling (setting a new `scheduled_at`) clears this column
--        back to NULL — see services/lg.customer.service.js:rescheduleGift
--        — so "cancel then reschedule" genuinely brings the gift back to
--        the cron's due-list, not just cosmetically in the UI.
--      - The frontend treats a 'scheduled' instance with a non-null
--        `schedule_cancelled_at` as "Cancelled" for display purposes only
--        — no new customer-facing status string, no schema-level status
--        enum change.
--
-- 2. `audit_events.actor_type` CHECK widened to add 'customer' — Resend/
--    Correct (Part B/C) call the existing `correctDelivery()` shared core
--    (services/lg.delivery.service.js), which already logs an
--    AUDIT_ACTION.DELIVERY_CORRECTED event on a real address correction.
--    Every existing actor_type value (business_owner/manager/staff, admin,
--    system, redeem_pin_staff) describes a MERCHANT-or-platform-side
--    actor; a signed-in CUSTOMER correcting their own gift's recipient
--    email is a genuinely new kind of actor this table has never
--    represented, not a reuse of any existing bucket — same reasoning
--    124_redeem_pins.sql used to justify adding 'redeem_pin_staff' rather
--    than folding it into 'system'/'business_staff'.
-- ============================================================

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS schedule_cancelled_at timestamptz;

COMMENT ON COLUMN gift_instances.schedule_cancelled_at IS
  'Set when the buyer cancels a still-scheduled delivery (TASK 28). status stays ''scheduled'' and scheduled_at is untouched — this column alone is what the cron (getDueScheduledInstances) excludes on. Cleared back to NULL by a subsequent reschedule.';

ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_actor_type_check;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_actor_type_check
  CHECK (actor_type IN ('business_owner', 'business_manager', 'business_staff', 'admin', 'system', 'redeem_pin_staff', 'customer'));
