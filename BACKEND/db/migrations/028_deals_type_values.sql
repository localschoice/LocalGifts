-- ============================================================
-- Migration: 028_deals_type_values
-- Rename deal_type enum values to simple uppercase tokens:
--   'Instant Reward'   → 'INSTANT'
--   'Loyalty Privilege'→ 'LOYALTY'
--   'Unlock Reward'    → 'UNLOCK'
-- ============================================================

-- 1. Drop the old CHECK constraint (named by Postgres at column creation)
ALTER TABLE deals
  DROP CONSTRAINT IF EXISTS deals_deal_type_check;

-- 2. Migrate existing rows to the new values
UPDATE deals SET deal_type = 'INSTANT' WHERE deal_type = 'Instant Reward';
UPDATE deals SET deal_type = 'LOYALTY' WHERE deal_type = 'Loyalty Privilege';
UPDATE deals SET deal_type = 'UNLOCK'  WHERE deal_type = 'Unlock Reward';

-- 3. Add the new CHECK constraint with the updated values
ALTER TABLE deals
  ADD CONSTRAINT deals_deal_type_check
    CHECK (deal_type IN ('INSTANT', 'LOYALTY', 'UNLOCK'));
