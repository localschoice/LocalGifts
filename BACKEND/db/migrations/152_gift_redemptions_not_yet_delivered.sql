-- ============================================================
-- Migration: 152_gift_redemptions_not_yet_delivered
--
-- Pre-launch 50-point check #16 fix. Real, confirmed bug: a SCHEDULED gift
-- instance (delivery_mode='scheduled', not yet delivered to its recipient)
-- had `status='scheduled'` (not terminal) and `expires_at=null` (its
-- validity clock only starts once actually delivered), so
-- `lg.scan.service.js:computeLiveEligibility` fell through both checks and
-- returned 'redeemable' — confirmed live: a gift scheduled 2 days in the
-- future was successfully PARTIALLY REDEEMED at a business's counter
-- before ever being sent to its recipient.
--
-- Fixed in application code (computeLiveEligibility now returns
-- 'not_yet_delivered' for a scheduled instance, rejected with a new
-- REDEMPTION_REJECT_REASON.NOT_YET_DELIVERED) — this migration is the
-- matching schema change: `gift_redemptions.reject_reason`'s own CHECK
-- constraint (117_localgifts_core.sql) didn't know about this new value,
-- so the rejection worked but the audit-trail row silently failed to
-- write (confirmed live: `logRedemptionAttempt` caught and logged a
-- constraint-violation error internally — the transaction was correctly
-- blocked, but the attempt itself went unrecorded, a real regression on
-- "every transaction must remain traceable").
-- ============================================================

ALTER TABLE gift_redemptions DROP CONSTRAINT IF EXISTS gift_redemptions_reject_reason_check;

ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
  CHECK (reject_reason IS NULL OR reject_reason IN (
    'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered'
  ));
