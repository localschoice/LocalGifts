-- ============================================================
-- Migration: 021_pass_customer_name
-- Adds customer_name to passes so each pass record carries
-- the buyer's name without requiring a join to payments.
-- ============================================================

ALTER TABLE passes
  ADD COLUMN customer_name TEXT NOT NULL DEFAULT '';

ALTER TABLE passes
  ALTER COLUMN customer_name DROP DEFAULT;
