-- ============================================================
-- Migration: 079_partner_invites
-- One-time, 7-day-expiring tokens sent to a partner so they can
-- set a password and claim (or link) their login. Only the sha256
-- hash of the token is stored — the raw token exists only in the
-- emailed URL, same pattern as any other bearer-token table.
-- ============================================================

CREATE TABLE IF NOT EXISTS partner_invites (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_invites_partner ON partner_invites (partner_id);

ALTER TABLE partner_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_invites"
  ON partner_invites FOR ALL
  USING (auth.role() = 'service_role');
