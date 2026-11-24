-- ============================================================
-- Migration: 118_localgifts_payments_pass_type
-- payments.pass_type is NOT NULL with a CHECK restricting it to the 4 pass
-- types (017_add_1year_pass_type.sql). LG checkout reuses `payments` with
-- pass_type='lg_gift' as a free-text label for the non-pass product (see
-- services/lg.checkout.service.js:createPendingGiftPayment) rather than
-- making the column nullable — smaller change, and every existing reader of
-- payments.pass_type already branches on `payments.product` first.
-- ============================================================

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_pass_type_check;

ALTER TABLE payments
  ADD CONSTRAINT payments_pass_type_check
  CHECK (pass_type IN ('3days', '3weeks', '3months', '1year', 'lg_gift'));
