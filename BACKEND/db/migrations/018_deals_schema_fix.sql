-- ============================================================
-- Migration: 018_deals_schema_fix
-- Aligns the deals table with the three-deal-type model:
--   Type 1 — Instant Reward  (no minimum spend required)
--   Type 2 — Loyalty Privilege (optional minimum order)
--   Type 3 — Unlock Reward  (spending threshold required)
--
-- Changes:
--   1. spend_threshold  — drop NOT NULL (optional for types 1 & 2)
--   2. trigger_moment   — drop NOT NULL (optional / inferred by type)
--   3. title            — drop NOT NULL so bilingual fields are canonical
--   4. Add updated_at   — missing from deals unlike locations
-- ============================================================

-- 1. spend_threshold is optional (Instant Reward has no minimum spend)
ALTER TABLE deals
  ALTER COLUMN spend_threshold DROP NOT NULL;

-- 2. trigger_moment is optional (inferred from deal_type; explicit override allowed)
ALTER TABLE deals
  ALTER COLUMN trigger_moment DROP NOT NULL;

-- 3. Legacy title column — relax NOT NULL so new records only need title_nl/title_en
ALTER TABLE deals
  ALTER COLUMN title DROP NOT NULL;

-- 4. Add updated_at to deals (was missing; locations already has it)
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS deals_updated_at ON deals;
CREATE TRIGGER deals_updated_at
BEFORE UPDATE ON deals
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
