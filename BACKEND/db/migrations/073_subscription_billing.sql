-- Migration: 073_subscription_billing.sql
-- Adds Mollie Subscriptions support for the 1year pass, billed monthly
-- (€6/month) instead of a single €72 upfront charge. The first month is a
-- one-off "first" Mollie payment (existing checkout flow); Mollie then
-- auto-triggers the remaining 11 monthly charges via a Subscription, which
-- arrive at the same webhook with no pre-existing `payments` row — so we
-- need a way to trace a recurring payment back to its pass.

ALTER TABLE passes
  ADD COLUMN IF NOT EXISTS mollie_customer_id     TEXT,
  ADD COLUMN IF NOT EXISTS mollie_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS is_recurring            BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS mollie_customer_id     TEXT,
  ADD COLUMN IF NOT EXISTS mollie_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS sequence_type          TEXT NOT NULL DEFAULT 'oneoff'
    CHECK (sequence_type IN ('oneoff', 'first', 'recurring'));

CREATE INDEX IF NOT EXISTS idx_passes_mollie_subscription_id ON passes (mollie_subscription_id);
