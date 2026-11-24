-- ============================================================
-- 216: processing-cost rule (06 Nov master pack, PC-01)
--
-- lg_checkout_intents.payment_fee_cents = the "Extra betaalkosten" the buyer pays on top for the chosen payment method: the provider fee
-- above the EUR 0.50 LocalGifts covers (constants/paymentFees.js). Part of amount_cents (the Mollie total); never part of what the
-- business is owed. 0 for every existing intent and for any method whose fee is EUR 0.50 or less (iDEAL today).
-- Additive only. Apply BEFORE the backend (the checkout reads the column). Safe to re-run.
-- ============================================================
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS payment_fee_cents integer NOT NULL DEFAULT 0;
ALTER TABLE lg_checkout_intents DROP CONSTRAINT IF EXISTS lg_checkout_intents_payment_fee_cents_check;
ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_payment_fee_cents_check CHECK (payment_fee_cents >= 0 AND payment_fee_cents <= 1000);
NOTIFY pgrst, 'reload schema';
