-- ============================================================
-- Migration: 212_checkout_intent_75
--
-- EUR 75 is an approved Value amount (Voucher Strategy, client answer 06 Nov;
-- VALUE_GIFT_DENOMINATIONS_CENTS in constants/localgifts.js), and the checkout
-- code accepts it - but the database rule from migration 172 still lists only
-- 10 / 25 / 50 / 100. A customer choosing EUR 75 on a flexible Value Gift would
-- get an error when the checkout is saved.
--
-- Only lg_checkout_intents changes. LG Cards (lg_cards, lg_card_denominations)
-- are a separate product with their own amounts and are left as they are.
-- No data changes; existing rows all satisfy the wider rule.
-- ============================================================

ALTER TABLE lg_checkout_intents DROP CONSTRAINT IF EXISTS lg_checkout_intents_selected_value_cents_check;
ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_selected_value_cents_check
  CHECK (selected_value_cents IS NULL OR selected_value_cents IN (1000, 2500, 5000, 7500, 10000));
