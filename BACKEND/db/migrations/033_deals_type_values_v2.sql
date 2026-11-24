-- ============================================================
-- Migration: 033_deals_type_values_v2
-- Rename deal_type enum values:
--   'INSTANT' → 'Direct Benefit'
--   'LOYALTY' → 'Loyalty Reward'
--   'UNLOCK'  → 'Spend & Unlock'
-- ============================================================

-- 1. Drop the existing CHECK constraint
ALTER TABLE deals
  DROP CONSTRAINT IF EXISTS deals_deal_type_check;

-- 2. Migrate existing rows to the new values
UPDATE deals SET deal_type = 'Direct Benefit' WHERE deal_type = 'INSTANT';
UPDATE deals SET deal_type = 'Loyalty Reward' WHERE deal_type = 'LOYALTY';
UPDATE deals SET deal_type = 'Spend & Unlock'  WHERE deal_type = 'UNLOCK';

-- 3. Add the new CHECK constraint with the updated values
ALTER TABLE deals
  ADD CONSTRAINT deals_deal_type_check
    CHECK (deal_type IN ('Direct Benefit', 'Loyalty Reward', 'Spend & Unlock'));
