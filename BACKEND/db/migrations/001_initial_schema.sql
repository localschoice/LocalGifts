-- ============================================================
-- Migration: 001_initial_schema
-- Project:   Locals Choice
-- ============================================================

-- customers
CREATE TABLE customers (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email               TEXT        NOT NULL UNIQUE,
  password_hash       TEXT,
  name                TEXT        NOT NULL,
  locale              TEXT        NOT NULL DEFAULT 'nl',
  referral_code       TEXT        NOT NULL UNIQUE,
  total_referrals     INT         NOT NULL DEFAULT 0,
  total_credit_cents  INT         NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- passes
CREATE TABLE passes (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id                 TEXT        NOT NULL UNIQUE,          -- short public identifier (nanoid)
  secure_token            TEXT        NOT NULL UNIQUE,          -- private token, never equals pass_id
  customer_id             UUID        REFERENCES customers(id) ON DELETE SET NULL,
  pass_type               TEXT        NOT NULL CHECK (pass_type IN ('3days', '3weeks', '3months')),
  status                  TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invalid')),
  activation_date         TIMESTAMPTZ NOT NULL,
  expiration_date         TIMESTAMPTZ NOT NULL,
  terms_accepted_at       TIMESTAMPTZ NOT NULL,                 -- legal compliance, never null
  referred_by_customer_id UUID        REFERENCES customers(id) ON DELETE SET NULL,
  partner_id              UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- payments
CREATE TABLE payments (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  mollie_payment_id TEXT        NOT NULL UNIQUE,
  pass_id           UUID        REFERENCES passes(id) ON DELETE SET NULL,
  amount_cents      INT         NOT NULL,
  currency          TEXT        NOT NULL DEFAULT 'EUR',
  status            TEXT        NOT NULL,
  customer_email    TEXT        NOT NULL,
  pass_type         TEXT        NOT NULL,
  terms_accepted_at TIMESTAMPTZ NOT NULL,
  customer_name     TEXT        NOT NULL,
  processed_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- webhook_events — idempotency table, service_role only
CREATE TABLE webhook_events (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  mollie_payment_id TEXT        NOT NULL,
  event_type        TEXT        NOT NULL,
  processed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mollie_payment_id, event_type)
);

-- scan_logs
CREATE TABLE scan_logs (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_id    UUID        NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  result     TEXT        NOT NULL
);

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_passes_customer_id          ON passes(customer_id);
CREATE INDEX idx_passes_referred_by          ON passes(referred_by_customer_id);
CREATE INDEX idx_passes_status_expiration    ON passes(status, expiration_date);
CREATE INDEX idx_payments_pass_id            ON payments(pass_id);
CREATE INDEX idx_payments_customer_email     ON payments(customer_email);
CREATE INDEX idx_webhook_events_payment_id   ON webhook_events(mollie_payment_id);
CREATE INDEX idx_scan_logs_pass_id           ON scan_logs(pass_id);

-- ============================================================
-- Row Level Security
-- Service role bypasses RLS entirely — policies govern client access only.
-- ============================================================

ALTER TABLE customers      ENABLE ROW LEVEL SECURITY;
ALTER TABLE passes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments       ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_logs      ENABLE ROW LEVEL SECURITY;

-- customers: authenticated users see and update only their own row
CREATE POLICY "customers: owner select"
  ON customers FOR SELECT TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "customers: owner update"
  ON customers FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- passes: authenticated owner reads their own passes
CREATE POLICY "passes: owner select"
  ON passes FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

-- passes: anon can read a pass by pass_id (QR scan / pass display, no auth required)
CREATE POLICY "passes: anon read by pass_id"
  ON passes FOR SELECT TO anon
  USING (pass_id IS NOT NULL);

-- payments: authenticated owner reads payments by email
CREATE POLICY "payments: owner select"
  ON payments FOR SELECT TO authenticated
  USING (customer_email = auth.email());

-- scan_logs: authenticated owner reads scan history for their passes
CREATE POLICY "scan_logs: owner select"
  ON scan_logs FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM passes
      WHERE passes.id = scan_logs.pass_id
        AND passes.customer_id = auth.uid()
    )
  );

-- webhook_events: no client policies — locked to service_role only
