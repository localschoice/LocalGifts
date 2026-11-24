-- ============================================================
-- Migration: 078_partner_identity
-- Links a partner record to a Supabase Auth identity (profiles),
-- so a business owner can log in with the same account they use
-- as a customer, if they have one. profile_id is nullable because
-- a partner exists before anyone has claimed the login via invite.
--
-- status tracks whether the login has been claimed yet — separate
-- from the existing `active` boolean, which is the admin's
-- enable/disable switch for the partner's referral program.
-- ============================================================

ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending_invite'
    CHECK (status IN ('pending_invite', 'active'));

CREATE INDEX IF NOT EXISTS idx_partners_profile_id ON partners(profile_id);
