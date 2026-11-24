-- Migration: 008_referrals_partners.sql
--
-- Creates the referrals and partners tables, and extends the passes table
-- with referral tracking columns.
--
-- Run this in Supabase SQL editor.

-- ─── referrals ────────────────────────────────────────────────────────────────
-- Tracks individual referral events: which pass caused another pass to be bought.
-- UNIQUE on referred_pass_id ensures each purchase is attributed to at most one referrer.

CREATE TABLE IF NOT EXISTS referrals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_pass_id uuid NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  referred_pass_id uuid NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
  credit_cents     int  NOT NULL DEFAULT 250,
  created_at       timestamptz NOT NULL DEFAULT now(),

  UNIQUE (referred_pass_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals (referrer_pass_id);

ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to referrals"
  ON referrals FOR ALL
  USING (auth.role() = 'service_role');

-- ─── partners ────────────────────────────────────────────────────────────────
-- Admin-created partner records that carry their own referral_code.

CREATE TABLE IF NOT EXISTS partners (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  email           text UNIQUE NOT NULL,
  referral_code   text UNIQUE NOT NULL,
  total_referrals int  NOT NULL DEFAULT 0,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE partners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partners"
  ON partners FOR ALL
  USING (auth.role() = 'service_role');

-- ─── passes — new columns ────────────────────────────────────────────────────
-- referral_link:       the shareable link this pass owner can send to friends.
--                      Pattern: APP_URL + '/ref/' + pass_id  (public pass_id, safe to share)
-- referred_by_pass_id: if this pass was purchased via a referral link, this
--                      points to the referrer's passes.id (internal uuid).

ALTER TABLE passes
  ADD COLUMN IF NOT EXISTS referral_link       text,
  ADD COLUMN IF NOT EXISTS referred_by_pass_id uuid REFERENCES passes(id);
