-- Migration: 042_deal_usages.sql
-- Records each time a vendor selects a Choice Benefit after a valid pass scan.
--
-- Flow:
--   Vendor scans pass → pass is Active → vendor sees location's deals →
--   vendor taps the benefit used → one row inserted here.
--
-- Denormalized fields (deal_title, deal_type, pass_public_id, pass_type,
-- customer_name) are captured at usage time so the record stays meaningful
-- even if the deal is later edited or the pass expires.
--
-- scan_log_id links back to the scan_logs row that preceded this usage
-- (nullable so usage records can exist without a linked scan log).

CREATE TABLE IF NOT EXISTS deal_usages (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id        uuid        NOT NULL REFERENCES deals(id)     ON DELETE CASCADE,
  scan_log_id    uuid                 REFERENCES scan_logs(id) ON DELETE SET NULL,
  location_id    uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  vendor_id      uuid                 REFERENCES partners(id)  ON DELETE SET NULL,
  pass_id        uuid        NOT NULL REFERENCES passes(id)    ON DELETE CASCADE,

  -- Denormalized for audit stability
  deal_title     text        NOT NULL,
  deal_type      text,
  pass_public_id text,
  pass_type      text,
  customer_name  text,
  customer_id    uuid,
  device         text,

  used_at        timestamptz NOT NULL DEFAULT now()
);

-- RLS: service role only (same pattern as scan_logs)
ALTER TABLE deal_usages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to deal_usages"
  ON deal_usages FOR ALL
  USING (auth.role() = 'service_role');

-- Indexes for admin filtering
CREATE INDEX IF NOT EXISTS idx_deal_usages_used_at      ON deal_usages (used_at DESC);
CREATE INDEX IF NOT EXISTS idx_deal_usages_deal_id      ON deal_usages (deal_id);
CREATE INDEX IF NOT EXISTS idx_deal_usages_location_id  ON deal_usages (location_id);
CREATE INDEX IF NOT EXISTS idx_deal_usages_vendor_id    ON deal_usages (vendor_id);
CREATE INDEX IF NOT EXISTS idx_deal_usages_pass_id      ON deal_usages (pass_id);
CREATE INDEX IF NOT EXISTS idx_deal_usages_customer_id  ON deal_usages (customer_id);
