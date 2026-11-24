-- ============================================================
-- Migration: 011_payments_locale
-- Adds locale to payments so the confirmation email is sent
-- in the language the customer selected at checkout.
-- Defaults to 'nl' for all existing rows.
-- ============================================================

ALTER TABLE payments
  ADD COLUMN locale TEXT NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl', 'en'));
