-- ============================================================
-- Migration: 020_partner_dashboard_token
-- Adds a private dashboard_token to each partner row.
-- The token is a 64-char hex string generated server-side on
-- partner creation. It is the sole access credential for the
-- partner's private dashboard — never expose it in admin list
-- responses; only ever deliver it via email.
-- ============================================================

ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS dashboard_token TEXT UNIQUE;

-- Backfill any existing partner rows that predate this migration.
-- gen_random_bytes(32) produces 32 bytes → encode as hex = 64 chars.
UPDATE partners
SET dashboard_token = encode(gen_random_bytes(32), 'hex')
WHERE dashboard_token IS NULL;

-- Enforce NOT NULL going forward (new rows always provide the token).
ALTER TABLE partners
  ALTER COLUMN dashboard_token SET NOT NULL;
