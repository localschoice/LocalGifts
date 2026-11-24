-- Migration: 041_scan_location_context.sql
-- Adds per-location scan tokens so each venue gets a unique scan URL.
-- Also enriches scan_logs with the location, vendor (partner), and device
-- that originated each scan.
--
-- scan_token  — 64-char hex secret unique to each location.
--               Embedded in the vendor's scan URL: /scan/<scan_token>
--               Backend resolves token → location → partner on every scan.
--
-- scan_logs additions:
--   location_id  — which location the scan happened at (nullable; null = anonymous)
--   vendor_id    — partners.id of the vendor who owns that location (denormalized)
--   device       — friendly UA string, e.g. "iPhone / Safari" (nullable)

-- ── locations: add scan_token ─────────────────────────────────────────────────

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS scan_token text UNIQUE;

-- Backfill existing rows so every location already has a token
UPDATE locations
SET scan_token = encode(gen_random_bytes(32), 'hex')
WHERE scan_token IS NULL;

-- Enforce NOT NULL going forward
ALTER TABLE locations
  ALTER COLUMN scan_token SET NOT NULL;

-- Fast lookup: validate endpoint resolves scan_token → location on every scan
CREATE INDEX IF NOT EXISTS idx_locations_scan_token ON locations (scan_token);

-- ── scan_logs: add location/vendor/device columns ─────────────────────────────

ALTER TABLE scan_logs
  ADD COLUMN IF NOT EXISTS location_id  uuid REFERENCES locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vendor_id    uuid REFERENCES partners(id)  ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS device       text;

CREATE INDEX IF NOT EXISTS idx_scan_logs_location_id ON scan_logs (location_id);
CREATE INDEX IF NOT EXISTS idx_scan_logs_vendor_id   ON scan_logs (vendor_id);
