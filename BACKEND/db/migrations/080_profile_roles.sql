-- ============================================================
-- Migration: 080_profile_roles
-- Explicit roles for a profile — a person can hold both 'customer'
-- and 'partner' at once, so this is a junction table rather than a
-- single profiles.role column. 'partner' rows are written only when
-- a partner_invites token is completed (see business.auth.service.js).
-- ============================================================

CREATE TABLE IF NOT EXISTS profile_roles (
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('customer', 'partner')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, role)
);

ALTER TABLE profile_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to profile_roles"
  ON profile_roles FOR ALL
  USING (auth.role() = 'service_role');
