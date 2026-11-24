-- ============================================================
-- Migration: 166_lg_card_payments_pass_type
-- Review-doc item 6 ("LG Card") — found live while verifying the checkout
-- flow end-to-end: payments.pass_type is NOT truly free text (an earlier
-- comment in lg.checkout.service.js said so, incorrectly) — it has a real
-- CHECK constraint (118_localgifts_payments_pass_type.sql), currently
-- allowing 'lg_gift' alongside the 4 real pass types. Same pattern as that
-- migration: add 'lg_card' to the allowed list, don't make the column
-- nullable.
-- ============================================================

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_pass_type_check;

ALTER TABLE payments
  ADD CONSTRAINT payments_pass_type_check
  CHECK (pass_type IN ('3days', '3weeks', '3months', '1year', 'lg_gift', 'lg_card'));
