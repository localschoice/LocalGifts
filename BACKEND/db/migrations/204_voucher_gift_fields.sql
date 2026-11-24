-- Migration 204: Voucher Strategy 1.0 - fields on the Gift, the business and the checkout intent.
--
--   gifts.reference_value_*      the Offer's t.w.v. and Admin's verification of it. The card colour of an Offer comes from this value,
--                                never from price_cents (spec section 3). Existing Offers stay NULL and stay live; they render a neutral card.
--   locations.card_slogan_nl/en  optional, Admin-only (client decision: no tagline exists, never invent one).
--   lg_checkout_intents.terms_snapshot
--                                the terms the buyer saw at the Pay step; copied onto the Gift at issuance.
-- Additive and idempotent. Deploy before the backend that selects these columns.

BEGIN;

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS reference_value_cents int,
  ADD COLUMN IF NOT EXISTS reference_value_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS reference_value_verified_by uuid;

ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_reference_value_positive;
ALTER TABLE gifts ADD CONSTRAINT gifts_reference_value_positive CHECK (reference_value_cents IS NULL OR reference_value_cents > 0);

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS card_slogan_nl text,
  ADD COLUMN IF NOT EXISTS card_slogan_en text;

ALTER TABLE locations DROP CONSTRAINT IF EXISTS locations_card_slogan_length;
ALTER TABLE locations ADD CONSTRAINT locations_card_slogan_length
  CHECK ((card_slogan_nl IS NULL OR char_length(card_slogan_nl) <= 80) AND (card_slogan_en IS NULL OR char_length(card_slogan_en) <= 80));

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS terms_snapshot jsonb;

COMMIT;

NOTIFY pgrst, 'reload schema';
