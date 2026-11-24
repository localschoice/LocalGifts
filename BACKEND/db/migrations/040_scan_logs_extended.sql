-- Migration: 040_scan_logs_extended.sql
-- Extends scan_logs to capture richer context needed for the admin scan-log review page.
--
-- New columns:
--   pass_public_id  — the 12-char nanoid shown in the UI (denormalized from passes.pass_id)
--   pass_type       — 3days / 3weeks / 3months / 1year (denormalized, immutable)
--   customer_name   — denormalized from passes.customer_name at scan time
--   customer_id     — profiles.id FK (nullable; for click-through to customer detail)
--   reason          — human-readable failure reason (null for valid scans)
--
-- Result constraint is widened to accommodate future scan outcomes:
--   AlreadyScanned  — pass was already scanned within the same day (future)
--   WrongVendor     — pass scanned at a location it is not valid for (future)
--   NotFound        — no pass found for the supplied pass_id (future, no FK possible)

ALTER TABLE scan_logs
  ADD COLUMN IF NOT EXISTS pass_public_id  text,
  ADD COLUMN IF NOT EXISTS pass_type       text,
  ADD COLUMN IF NOT EXISTS customer_name   text,
  ADD COLUMN IF NOT EXISTS customer_id     uuid,
  ADD COLUMN IF NOT EXISTS reason          text;

-- Widen the inline CHECK constraint (Postgres names it scan_logs_result_check by default)
ALTER TABLE scan_logs DROP CONSTRAINT IF EXISTS scan_logs_result_check;
ALTER TABLE scan_logs ADD CONSTRAINT scan_logs_result_check
  CHECK (result IN ('Active', 'Expired', 'Invalid', 'AlreadyScanned', 'WrongVendor', 'NotFound'));

-- Indexes for fast admin filtering and time-ordered display
CREATE INDEX IF NOT EXISTS idx_scan_logs_scanned_at  ON scan_logs (scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_logs_result       ON scan_logs (result);
CREATE INDEX IF NOT EXISTS idx_scan_logs_pass_type    ON scan_logs (pass_type);
CREATE INDEX IF NOT EXISTS idx_scan_logs_customer_id  ON scan_logs (customer_id);
