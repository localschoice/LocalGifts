-- ============================================================
-- Migration: 211_gift_chargeback_lock
--
-- Chargebacks. When a buyer's bank reverses a Gift payment, Mollie keeps the
-- payment's status at 'paid' and only sets amountChargedBack - so until now
-- the webhook saw "paid, already processed" and dropped the event. The Gift
-- stayed fully usable after the money was taken back.
--
-- The backend now puts the Gift on hold with refund_lock = 'chargeback'
-- (services/lg.chargeback.service.js). Every path that already respects a
-- refund lock then holds automatically: redemption (scan eligibility and the
-- guarded UPDATE), a new refund, and the derived voucher status. If Mollie
-- reports the chargeback reversed (amountChargedBack back to 0), the hold is
-- lifted again.
--
-- Only the CHECK constraint changes. No data changes.
-- ============================================================

ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_refund_lock_check;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_refund_lock_check
  CHECK (refund_lock IS NULL OR refund_lock IN ('pending', 'failed', 'chargeback'));
