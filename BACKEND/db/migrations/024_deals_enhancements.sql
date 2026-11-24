-- ============================================================
-- Migration: 024_deals_enhancements
-- Adds full per-deal configuration support:
--   1. Date range (start_date, end_date) for time-limited deals
--   2. Deal image URL for visual appeal
--   3. Benefit type (fixed € or percent %) + numeric benefit value
--   4. Structured valid days / time window
--   5. Bonus Unlock checkpoints JSONB for multi-tier spending rewards
--
-- Idempotent: safe to re-run (all ADD COLUMN use IF NOT EXISTS).
-- ============================================================

-- 1. Date range columns (used for filtering on public endpoints)
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS start_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ;

-- 2. Single deal image URL (stored in the existing location-images bucket)
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS image_url TEXT;

-- 3. Benefit type (fixed € or percent %) — defaults to 'fixed' for backward compatibility
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS benefit_type VARCHAR(10) CHECK (benefit_type IN ('fixed', 'percent')) DEFAULT 'fixed';

-- 3b. Numeric benefit value (e.g. 15 → "15% off", 5 → "€5 off").
--     The existing `benefit` text column is kept as an optional human label
--     (e.g. "Free dessert") for non-numeric perks.
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS benefit_value NUMERIC(10,2);

-- 3c. `benefit` is no longer strictly required now that a numeric value can
--     stand in for it. Relax the NOT NULL constraint.
ALTER TABLE deals
  ALTER COLUMN benefit DROP NOT NULL;

-- 4. Structured "valid days / times".
--    valid_days: JSONB array of lowercase weekday names, e.g. ["tuesday","wednesday"].
--    NULL or [] means "any day".
--    valid_time_start / valid_time_end: optional daily time window (NULL = all day).
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS valid_days JSONB,
  ADD COLUMN IF NOT EXISTS valid_time_start TIME,
  ADD COLUMN IF NOT EXISTS valid_time_end TIME;

-- 5. Checkpoints JSONB for Bonus Unlock Deal tiers.
--    Structure: [{ "amount": number, "benefit_type": "fixed"|"percent",
--                  "benefit_value": number, "label": string }, ...]
--    Only used when deal_type = 'Unlock Reward' and the admin wants multiple tiers.
--    When checkpoints is populated, spend_threshold becomes optional/ignored.
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS checkpoints JSONB;
