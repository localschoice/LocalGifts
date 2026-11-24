-- ============================================================
-- Migration: 172_gift_detail_uxui_pack
-- UXUI pack §5 ("Gift Detail — Offer and Value variants") + §6 (Checkout
-- Flow) — three real gaps closed, per direct project-owner decisions:
--
-- 1. `gifts.is_flexible_value` — a Value gift can now be created WITHOUT a
--    single merchant-fixed amount; the customer instead picks one of the
--    same 4 global amounts VALUE_GIFT_DENOMINATIONS_CENTS already defines
--    (constants/localgifts.js — the exact tile set the merchant wizard's
--    own single-tile picker already uses, €10/€25/€50/€100), right on the
--    Gift Detail page, same posture as buying an LG Card. A flexible
--    gift's own `price_cents`/`value_cents` stay set to the LOWEST tier —
--    real, valid values (never null — `price_cents > 0` CHECK stays
--    satisfied) used only for catalog/Discover display ("From €X"), never
--    the actual charged amount once a customer picks a higher tier.
--
-- 2. `gifts.images` — a real multi-photo gallery (UXUI pack's "1/8" swipe
--    counter), replacing the single `image_url` column for display
--    purposes. Same jsonb-array-of-url-strings shape `locations.images`
--    already established (003_locations_deals.sql) — not a new pattern.
--    `image_url` is NOT dropped — existing rows/code that only ever wrote
--    one image keep working; new gifts populate `images` going forward,
--    with `image_url` kept as `images[0]` for any caller not yet updated
--    to read the array (back-compat during rollout, not a redundant
--    second source of truth long-term).
--
-- 3. `gifts.inclusions` — a real structured "What's included" list (UXUI
--    pack: an icon list, not free text) for Offer-type gifts. Replaces
--    the old stopgap of prefix-encoding this into `offer_conditions_*`
--    free text (see lib/offerDetails.js's own disclosed comment on that
--    stopgap). A plain jsonb array of short strings — same shape
--    reasoning as `images` above; the FRONTEND owns mapping a string to
--    an icon (lib/giftInclusionIcons.js, new), not a stored icon key, so
--    existing freeform text already in `offer_conditions_*` isn't
--    silently reinterpreted as something it was never intended to be.
-- ============================================================

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS is_flexible_value boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS inclusions jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Defense in depth, mirrors `assertValueGiftDenomination`'s own app-level
-- rule (services/business.lg.service.js) — `is_flexible_value` only ever
-- means something for a Value gift; an Offer gift can never be flagged
-- flexible (there's no "amount" concept for a fixed-arrangement Offer).
ALTER TABLE gifts
  ADD CONSTRAINT gifts_flexible_value_only_for_value_type
  CHECK (NOT is_flexible_value OR type = 'value');

COMMENT ON COLUMN gifts.is_flexible_value IS 'Value gift only — true means the customer picks the amount on Gift Detail (one of VALUE_GIFT_DENOMINATIONS_CENTS) instead of a merchant-fixed single tile.';
COMMENT ON COLUMN gifts.images IS 'jsonb array of image URL strings, display order = array order. image_url (legacy single-image column) stays in sync as images[0] for back-compat.';
COMMENT ON COLUMN gifts.inclusions IS 'jsonb array of short strings for the "What''s included" icon list — Offer gifts only by convention, not DB-enforced (an empty array for Value gifts is the real, honest state, not a violation).';

-- Backfill: every existing gift's lone `image_url` becomes images[0], so
-- the new gallery UI has real data to render from day one, not an empty
-- array for the entire existing catalog.
UPDATE gifts
SET images = jsonb_build_array(image_url)
WHERE image_url IS NOT NULL AND images = '[]'::jsonb;

-- 4. `lg_checkout_intents.selected_value_cents` — a flexible Value gift's
-- customer-chosen amount, carried on the intent row itself (not just
-- passed once at create time) so updateCheckoutIntent()'s own "refresh
-- amount_cents from the trusted source on every PATCH" pass has something
-- real to refresh FROM for a flexible gift, instead of reverting to the
-- gift's display-only lowest-tier price_cents on the next personalise-mode
-- edit. Same reusable tile set as `lg_card_value_cents` (migration 165),
-- deliberately NOT FK'd to `lg_card_denominations` — a flexible Gift's
-- amount is validated against VALUE_GIFT_DENOMINATIONS_CENTS
-- (constants/localgifts.js), a separate, Gift-scoped concept from LG
-- Card's own admin-priced denominations table, even though both currently
-- happen to use the same 4 face values.
ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS selected_value_cents int CHECK (selected_value_cents IS NULL OR selected_value_cents IN (1000, 2500, 5000, 10000));

COMMENT ON COLUMN lg_checkout_intents.selected_value_cents IS 'Set only when gift_template_id references a flexible-value Gift (gifts.is_flexible_value) — the customer''s chosen amount, server-validated. NULL for every other intent.';
