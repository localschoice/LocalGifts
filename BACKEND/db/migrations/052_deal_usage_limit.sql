-- Migration: 052_deal_usage_limit.sql
-- Client requirement: a configurable usage limit per deal — "per user, per
-- day, one time, etc." Generalizes the claim dedup mechanism added in
-- 051_claims_dedup_index.sql (which hardcoded "once ever") into three modes:
--   'once'      — a pass may claim this deal exactly one time, ever (previous
--                 hardcoded behavior — the default, so existing deals/claims
--                 are unaffected).
--   'per_day'   — a pass may claim this deal again on a new calendar day
--                 (Europe/Amsterdam), but only once per day.
--   'unlimited' — no dedup at all; every scan is claimable.

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS usage_limit_type VARCHAR(20)
    CHECK (usage_limit_type IN ('once', 'per_day', 'unlimited'))
    DEFAULT 'once';

-- claim_window_key buckets each claim into the period that must be unique
-- per (pass_id, deal_id): a constant for 'once', the Amsterdam calendar date
-- for 'per_day', and a fresh random value for 'unlimited' (guaranteed never
-- to collide, i.e. never blocks). One partial unique index below then
-- enforces all three limit types without per-deal conditional SQL.
ALTER TABLE claims
  ADD COLUMN IF NOT EXISTS claim_window_key text NOT NULL DEFAULT 'once';

DROP INDEX IF EXISTS uq_claims_active_pass_deal;
DROP INDEX IF EXISTS idx_claims_pass_id_deal_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_active_pass_deal_window
  ON claims (pass_id, deal_id, claim_window_key)
  WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS idx_claims_pass_id_deal_id
  ON claims (pass_id, deal_id, status);
