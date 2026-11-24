-- ============================================================
-- Migration: 017_add_1year_pass_type
-- Adds '1year' as a valid pass_type on the passes and payments
-- tables, and adds PRICE_1YEAR to documentation.
-- ============================================================

-- ─── passes ───────────────────────────────────────────────────────────────────

ALTER TABLE passes
  DROP CONSTRAINT IF EXISTS passes_pass_type_check;

ALTER TABLE passes
  ADD CONSTRAINT passes_pass_type_check
  CHECK (pass_type IN ('3days', '3weeks', '3months', '1year'));

-- ─── payments ─────────────────────────────────────────────────────────────────

ALTER TABLE payments
  DROP CONSTRAINT IF EXISTS payments_pass_type_check;

ALTER TABLE payments
  ADD CONSTRAINT payments_pass_type_check
  CHECK (pass_type IN ('3days', '3weeks', '3months', '1year'));
