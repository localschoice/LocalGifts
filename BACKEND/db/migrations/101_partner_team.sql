-- ============================================================
-- Migration: 101_partner_team
-- Team & Access — lets a partner Owner invite additional logins
-- (Manager / Staff) scoped to their own `partners` row. The Owner
-- itself is never stored here — it's derived at read time from
-- `partners` (name/email/profile_id), so "the last Owner can't be
-- removed" is true by construction (no route ever touches it).
--
-- `partner_member_invites` mirrors `partner_invites` (079): a raw
-- token is emailed, only its sha256 hash is stored, 7-day expiry,
-- `used_at` marks consumption.
-- ============================================================

CREATE TABLE IF NOT EXISTS partner_members (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id            uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  profile_id            uuid REFERENCES profiles(id) ON DELETE SET NULL, -- null until invite accepted
  name                  text NOT NULL,
  email                 text NOT NULL,
  base_role             text NOT NULL CHECK (base_role IN ('manager', 'staff')),
  permission_templates  text[] NOT NULL DEFAULT '{}', -- only meaningful when base_role = 'staff'
  status                text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'removed')),
  invited_by            uuid REFERENCES profiles(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_members_partner ON partner_members (partner_id);
CREATE INDEX IF NOT EXISTS idx_partner_members_profile ON partner_members (profile_id);

-- One non-removed row per (partner, email) — re-inviting the same
-- email after removal is allowed, duplicate active/invited rows are not.
CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_members_partner_email_active
  ON partner_members (partner_id, lower(email))
  WHERE status <> 'removed';

ALTER TABLE partner_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_members"
  ON partner_members FOR ALL
  USING (auth.role() = 'service_role');

CREATE TABLE IF NOT EXISTS partner_member_invites (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id  uuid NOT NULL REFERENCES partner_members(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_member_invites_member ON partner_member_invites (member_id);

ALTER TABLE partner_member_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_member_invites"
  ON partner_member_invites FOR ALL
  USING (auth.role() = 'service_role');
