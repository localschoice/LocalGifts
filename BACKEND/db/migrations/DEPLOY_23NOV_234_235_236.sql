-- LocalGifts deploy 23 Nov 2026: migrations 234 + 235 + 236 in order. Paste the whole file in Supabase > SQL Editor and Run.

-- ===== 234_christmas_page_banner =====
-- 234: Christmas occasion page banner (client handoff 20 Nov 2026, section 02). The supplied text-free banner photo
-- (/give-home/banner-kerst.jpg, shipped with the app) with the text as real UI, in the wording of the client's current screen (NL) and
-- translated mockup (EN). Only changes the kerst row, and only while it still holds the 18 Nov seed values; an Admin edit is kept.
BEGIN;
UPDATE give_occasion_pages
SET banner_image_url = '/give-home/banner-kerst.jpg', updated_at = now()
WHERE key = 'kerst' AND banner_image_url IS NULL;
UPDATE give_occasion_pages
SET banner_text_nl = 'Verras iemand met een bijzonder cadeau voor kerst.',
    banner_text_en = 'Surprise someone with a special gift for Christmas.',
    title_en = 'Christmas Gifts',
    updated_at = now()
WHERE key = 'kerst' AND banner_text_nl = 'Geef dit jaar iets lokaals onder de kerstboom.';
COMMIT;

-- ===== 235_business_preferences =====
-- 235: Zaakvoorkeuren (client answer 10, 19 Nov 2026; approved list in the 20 Nov handoff, section 03).
-- The 19 business preferences reuse the EXISTING Give option identifiers (give3_options kinds environment / accessibility / facility /
-- service, migration 218); only "In de zaak" is new (service.on_site). The business-wide choice is stored per location. It never switches
-- on fulfilment options for individual Gifts: existing pickup / delivery / on-site settings stay authoritative.
BEGIN;

INSERT INTO give3_options (kind, key, label_nl, label_en, display_order)
VALUES ('service', 'on_site', 'In de zaak', 'At the Business', 0)
ON CONFLICT (kind, key) DO NOTHING;

-- Approved English labels, used consistently in Business, Admin and consumer views. Dutch labels stay as they are.
UPDATE give3_options AS o SET label_en = v.en, updated_at = now()
FROM (VALUES
  ('accessibility', 'wheelchair', 'Wheelchair Accessible'), ('environment', 'water', 'Waterfront'), ('environment', 'beach', 'Beachfront'),
  ('environment', 'city_centre', 'Central Location'), ('facility', 'terrace', 'Outdoor Seating'),
  ('environment', 'nature', 'Natural Setting'), ('environment', 'indoors', 'Indoor'), ('environment', 'outdoors', 'Outdoor'),
  ('accessibility', 'accessible_toilet', 'Accessible Toilet'), ('accessibility', 'low_sensory', 'Low-Stimulation Environment'),
  ('accessibility', 'visually_impaired', 'Suitable for Visually Impaired Visitors'),
  ('facility', 'parking', 'Parking Available'), ('facility', 'child_friendly', 'Child-Friendly'), ('facility', 'private_room', 'Private Space'),
  ('facility', 'groups', 'Suitable for Groups'),
  ('service', 'on_site', 'At the Business'), ('service', 'pickup', 'Pickup'), ('service', 'delivery', 'Delivery'),
  ('service', 'at_home', 'At the Customer''s Location')
) AS v(kind, key, en)
WHERE o.kind = v.kind AND o.key = v.key AND o.label_en IS DISTINCT FROM v.en;

CREATE TABLE IF NOT EXISTS location_give_options (
  location_id uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  option_id   uuid        NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (location_id, option_id)
);
CREATE INDEX IF NOT EXISTS idx_location_give_options_option ON location_give_options(option_id);
ALTER TABLE location_give_options ENABLE ROW LEVEL SECURITY; -- server-only access, like gift_give_options

COMMIT;

-- ===== 236_purchase_flow_gift_service =====
-- 236_purchase_flow_gift_service.sql
--
-- Client brief "Universal Purchase Flow, Gift Personalisation & Gift Service" (23 Nov 2026).
--
--   personalisation_mode   the choice made in the one purchase popup: 'guided' (2A occasion -> 2B card), 'editor' (the existing Gift
--                          Editor) or 'none' (continue without Gift Reveal). Stored on the checkout intent and frozen on the Gift.
--                          NULL = a checkout started before this release (treated as the existing editor).
--   reveal_share_token     Self Receive with a Gift Reveal: a SEPARATE link the buyer can share. It only opens the Reveal; it never gives
--                          the QR code, the Gift code, the secure Gift link, claiming or Gift management (enforced by its own endpoint,
--                          GET /api/lg/reveal-share/:token). NULL for a gift to someone else and for a purchase without Gift Reveal.
--
-- The universal Gift Service fee (EUR 1.99 on every purchase) needs no schema change: it is lg_checkout_intents.service_fee_cents, computed
-- by the server (services/lg.checkout.service.js:resolveCheckoutFees).
--
-- Safe to re-run. The backend tolerates this migration not being applied yet (the columns are written / read in their own statements).

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS personalisation_mode text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS personalisation_mode text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_token text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_personalisation_mode_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_personalisation_mode_check
      CHECK (personalisation_mode IS NULL OR personalisation_mode IN ('guided', 'editor', 'none'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_personalisation_mode_check') THEN
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_personalisation_mode_check
      CHECK (personalisation_mode IS NULL OR personalisation_mode IN ('guided', 'editor', 'none'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS gift_instances_reveal_share_token_key ON gift_instances (reveal_share_token) WHERE reveal_share_token IS NOT NULL;

COMMENT ON COLUMN lg_checkout_intents.personalisation_mode IS 'Purchase popup choice: guided | editor | none (23 Nov 2026 purchase flow). NULL = before this release.';
COMMENT ON COLUMN gift_instances.personalisation_mode IS 'Purchase popup choice frozen at issue: guided | editor | none.';
COMMENT ON COLUMN gift_instances.reveal_share_token IS 'Self Receive + Gift Reveal: Reveal-only share link token (no QR / code / ownership). NULL otherwise.';
