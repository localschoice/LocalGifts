-- Migration: 009_partner_referral.sql
--
-- Extends the partner referral system:
--   1. Links passes to partners via partner_id foreign key
--   2. Tracks per-purchase partner attribution in partner_referrals
--   3. Auto-increments partners.total_referrals via trigger

-- ─── passes — partner_id column ───────────────────────────────────────────────
-- Points to the partner whose link drove this purchase.

ALTER TABLE passes ADD COLUMN IF NOT EXISTS partner_id uuid REFERENCES partners(id);

-- ─── partner_referrals ────────────────────────────────────────────────────────
-- One row per pass purchased through a partner link.
-- UNIQUE on pass_id ensures each purchase is attributed to at most one partner.

CREATE TABLE IF NOT EXISTS partner_referrals (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid        NOT NULL REFERENCES partners(id),
  pass_id    uuid        NOT NULL REFERENCES passes(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pass_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_referrals_partner ON partner_referrals (partner_id);

ALTER TABLE partner_referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_referrals"
  ON partner_referrals FOR ALL
  USING (auth.role() = 'service_role');

-- ─── Trigger: auto-increment partners.total_referrals ─────────────────────────

CREATE OR REPLACE FUNCTION sync_partner_referral_totals()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE partners SET total_referrals = total_referrals + 1 WHERE id = NEW.partner_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER partner_referrals_sync_totals
AFTER INSERT ON partner_referrals
FOR EACH ROW EXECUTE FUNCTION sync_partner_referral_totals();
