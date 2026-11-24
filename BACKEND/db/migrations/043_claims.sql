-- Migration: 043_claims.sql
-- The core claims table for the customer-initiated benefit claim flow.
--
-- Flow:
--   Customer scans vendor QR → /claim/{scan_token}
--   Customer logs in (if not already) → system checks for active pass
--   Customer picks a benefit → claim inserted with status='pending'
--   Vendor confirms or rejects via private claim page
--   Admin sees full history
--
-- FK constraints are omitted intentionally — the migration runner context
-- may not resolve cross-table references. Referential integrity is enforced
-- at the application layer; all display fields are denormalized at insert time.

CREATE TABLE IF NOT EXISTS claims (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Reference IDs (no FK constraints — see note above)
  location_id    uuid        NOT NULL,
  vendor_id      uuid,
  pass_id        uuid        NOT NULL,
  deal_id        uuid,

  -- Customer (Supabase auth user)
  customer_id    uuid        NOT NULL,
  customer_name  text,

  -- Denormalized snapshot at claim time
  pass_public_id text,
  pass_type      text,
  deal_title     text        NOT NULL,
  deal_type      text,
  location_name  text,
  vendor_name    text,

  -- Status lifecycle
  status         text        NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  resolved_at    timestamptz
);

ALTER TABLE claims ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to claims"
  ON claims FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_claims_created_at  ON claims (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claims_status       ON claims (status);
CREATE INDEX IF NOT EXISTS idx_claims_location_id  ON claims (location_id);
CREATE INDEX IF NOT EXISTS idx_claims_vendor_id    ON claims (vendor_id);
CREATE INDEX IF NOT EXISTS idx_claims_customer_id  ON claims (customer_id);
CREATE INDEX IF NOT EXISTS idx_claims_pass_id      ON claims (pass_id);
