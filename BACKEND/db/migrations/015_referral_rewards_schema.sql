-- ============================================================
-- Migration: 015_referral_rewards_schema
-- Updates the Deal and Payment entities and introduces a new
-- Reward entity to support the revised referral reward system.
-- ============================================================

-- ─── deals — new fields ───────────────────────────────────────────────────────

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS deal_type    TEXT CHECK (deal_type IN ('Instant Reward', 'Loyalty Privilege', 'Unlock Reward')),
  ADD COLUMN IF NOT EXISTS title_nl     TEXT,
  ADD COLUMN IF NOT EXISTS title_en     TEXT,
  ADD COLUMN IF NOT EXISTS description_nl TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS sort_order   INT  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS start_date   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_date     TIMESTAMPTZ;

-- ─── payments — new fields ────────────────────────────────────────────────────

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS original_amount  NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS discount_amount  NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS final_amount     NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS referrer_type    TEXT CHECK (referrer_type IN ('user', 'vendor', 'none')) NOT NULL DEFAULT 'none';

-- ─── rewards ──────────────────────────────────────────────────────────────────
-- One row per referral reward event tied to a completed payment.
-- referrer_id points to either passes.id (user) or partners.id (vendor).

CREATE TABLE IF NOT EXISTS rewards (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id              UUID        NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  pass_id                 UUID        NOT NULL REFERENCES passes(id)   ON DELETE CASCADE,
  referrer_id             UUID        NOT NULL,
  referral_type           TEXT        NOT NULL CHECK (referral_type IN ('user', 'vendor')),
  reward_amount           NUMERIC(10,2) NOT NULL,
  reward_percentage_used  NUMERIC(5,2),
  status                  TEXT        NOT NULL DEFAULT 'Pending'
                            CHECK (status IN ('Pending', 'Approved', 'Paid', 'Invalid')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rewards_payment_id  ON rewards (payment_id);
CREATE INDEX IF NOT EXISTS idx_rewards_pass_id     ON rewards (pass_id);
CREATE INDEX IF NOT EXISTS idx_rewards_referrer_id ON rewards (referrer_id);

ALTER TABLE rewards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to rewards"
  ON rewards FOR ALL
  USING (auth.role() = 'service_role');

-- updated_at trigger for rewards

DROP TRIGGER IF EXISTS rewards_updated_at ON rewards;
CREATE TRIGGER rewards_updated_at
BEFORE UPDATE ON rewards
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
