-- Migration: 057_payments_invoicing.sql
-- Extends the existing payments table (001_initial_schema.sql /
-- 015_referral_rewards_schema.sql) to support the customer invoices/payment
-- history feature, instead of introducing a duplicate transactions table —
-- payments already records one row per checkout attempt (pending at
-- initiation, updated on webhook confirmation) which is exactly the shape
-- requested.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS customer_id      UUID REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS discount_percent INT,
  ADD COLUMN IF NOT EXISTS discount_code    TEXT,
  ADD COLUMN IF NOT EXISTS code_type        TEXT CHECK (code_type IN ('referral', 'partner')),
  ADD COLUMN IF NOT EXISTS invoice_number   TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS paid_at          TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payments_customer_id    ON payments (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_number ON payments (invoice_number);

-- Invoice numbers are generated exactly once, when a payment first turns
-- 'paid' (guarded upstream by the existing webhook_events idempotency lock),
-- so a plain sequence is sufficient — no need for per-request locking.
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START 1;

CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS text
LANGUAGE sql
AS $$
  SELECT 'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('invoice_number_seq')::text, 6, '0');
$$;
