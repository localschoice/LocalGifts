-- ============================================================
-- Migration: 173_gift_flexible_value_markup
-- Direct project-owner redesign of the flexible Value gift feature
-- (migration 172's `gifts.is_flexible_value`) — a flexible gift is now
-- its own fifth selectable "card" in the merchant wizard (image
-- /vouchers/flexible.jpg), and the merchant sets a real per-tier MARKUP,
-- not just a single display price:
--
--   "if they write 5 it will mean 25 will be sold for 30, 50 for 55"
--
-- i.e. the customer-chosen tile's real charge is
-- VALUE_GIFT_DENOMINATIONS_CENTS[tile] + flexible_markup_cents, computed
-- server-side (resolveGiftChargeAmountCents, lg.checkout.service.js) —
-- never trusted from the client. `price_cents`/`value_cents` stay set to
-- the lowest tier (unchanged convention from migration 172) for catalog
-- "From €X" display, where X already includes this markup.
-- ============================================================

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS flexible_markup_cents int NOT NULL DEFAULT 0 CHECK (flexible_markup_cents >= 0);

COMMENT ON COLUMN gifts.flexible_markup_cents IS 'Flexible Value gift only (gifts.is_flexible_value) — added to EVERY tier''s face value to get that tile''s real charge, e.g. markup=500 means the €25 tile charges €30. Always 0 for a non-flexible gift.';
