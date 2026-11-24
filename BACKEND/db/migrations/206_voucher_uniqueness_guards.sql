-- Migration 206: Voucher Strategy 1.0 - database-level guarantees.
--
--   one Gift per payment    a repeated webhook cannot issue a second Gift, however it races (spec section 7)
--   one Offer redemption    Offer ledger rows are the only success rows with balance_after_cents NULL (Value rows always carry a number)
--
-- Separate from 204/205 on purpose: if live data already breaks either rule, this one stops with a clear message and changes nothing,
-- while the additive migrations stay applied. Find the rows first:
--   SELECT payment_id, count(*) FROM gift_instances WHERE payment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
--   SELECT gift_instance_id, count(*) FROM gift_redemptions WHERE result = 'success' AND balance_after_cents IS NULL GROUP BY 1 HAVING count(*) > 1;

BEGIN;

DO $$
DECLARE
  duplicate_payments int;
  duplicate_offers int;
BEGIN
  SELECT count(*) INTO duplicate_payments FROM (
    SELECT payment_id FROM gift_instances WHERE payment_id IS NOT NULL GROUP BY payment_id HAVING count(*) > 1
  ) d;
  SELECT count(*) INTO duplicate_offers FROM (
    SELECT gift_instance_id FROM gift_redemptions WHERE result = 'success' AND balance_after_cents IS NULL GROUP BY gift_instance_id HAVING count(*) > 1
  ) d;
  IF duplicate_payments > 0 OR duplicate_offers > 0 THEN
    RAISE EXCEPTION 'migration 206 stopped: % payment(s) with more than one Gift, % Offer(s) with more than one successful redemption. Resolve these by hand first; see this file''s header.', duplicate_payments, duplicate_offers;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_instances_payment ON gift_instances(payment_id) WHERE payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_redemptions_offer_once ON gift_redemptions(gift_instance_id) WHERE result = 'success' AND balance_after_cents IS NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
