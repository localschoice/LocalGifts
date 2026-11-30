-- Deploy 30 Nov 2026 (2/2): migrations 247, 248, 250, 251, 253, 254. Run AFTER 252_nationwide_regions.sql. Each part is safe to re-run.

-- ===== 247_refund_fees_review_invites.sql
-- 247_refund_fees_review_invites.sql
-- Client confirmed answers, 30 Nov 2026 (LocalGifts_Confirmed_Answers.pdf).
--
-- 1. Answer 8 (refund amounts): a standard refund now also returns the paid video fee (unless the video was delivered with the Gift Reveal)
--    and the extra payment costs (no payment or cancellation fee may be charged). gift_refund_attempts records each part, next to the
--    Gift service columns of migration 246, so the business payout is never charged for LocalGifts' fees
--    (gift_instances.refunded_amount_cents keeps counting the Gift value only).
-- 2. Answer 5 (review invitations): an invitation after the 1st successful redemption, and again after the 3rd, 5th, ... of a Gift used in
--    parts. gift_reviews keeps one row per Gift; invite_due_at is the moment the current invitation became due (the email follows after the
--    usual delay) and is reset on each new invitation redemption.
-- 3. Answer 12 (scheduled delivery): the status reads "Gepland" in Dutch. Four LG CMS rows still said "Ingepland"; the CMS overrides the app.
-- Safe to re-run. The backend works without these columns until they exist (fees are then folded into service_fee_cents; only the first
-- review invitation is sent, its delay counted from created_at).

ALTER TABLE gift_refund_attempts
  ADD COLUMN IF NOT EXISTS video_fee_cents int NOT NULL DEFAULT 0 CHECK (video_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS retained_video_fee_cents int CHECK (retained_video_fee_cents IS NULL OR retained_video_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS payment_fee_cents int NOT NULL DEFAULT 0 CHECK (payment_fee_cents >= 0);

COMMENT ON COLUMN gift_refund_attempts.video_fee_cents IS 'Part of amount_cents that is the video fee (returned because the video was not delivered with the Gift Reveal).';
COMMENT ON COLUMN gift_refund_attempts.retained_video_fee_cents IS 'Video fee LocalGifts kept on this refund (video delivered). NULL for refunds from before migration 247.';
COMMENT ON COLUMN gift_refund_attempts.payment_fee_cents IS 'Part of amount_cents that is the extra payment costs paid at checkout (always returned, client answer 8).';

ALTER TABLE gift_reviews ADD COLUMN IF NOT EXISTS invite_due_at timestamptz;

-- Rows from before this migration keep created_at as their delay basis (as the backend used until now). Every such row belongs to a Gift
-- that was already used, so an unsent invitation on it is still an invitation after a redemption.
UPDATE gift_reviews SET invite_due_at = created_at WHERE invite_due_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_gift_reviews_invite_due ON gift_reviews(invite_due_at) WHERE invite_sent_at IS NULL AND submitted_at IS NULL;

COMMENT ON COLUMN gift_reviews.invite_due_at IS 'When the current review invitation became due (1st, 3rd, 5th, ... successful redemption; client answer 5, 30 Nov 2026).';

UPDATE lg_cms_content SET value = 'Gepland', updated_by = 'migration 247'
  WHERE locale = 'nl' AND key IN ('journey.scheduled', 'checkout.thankyou.status_scheduled', 'given.tabs.scheduled') AND value = 'Ingepland';
UPDATE lg_cms_content SET value = 'gepland', updated_by = 'migration 247'
  WHERE locale = 'nl' AND key = 'given.scheduled' AND value = 'ingepland';

-- ===== 248_home_brand_copy_30nov.sql
-- 248: Home "Help me choose" banner copy (client 30 Nov 2026, "Help me choose banner FINAL"). The LG CMS overrides the app
-- dictionaries, so the seeded rows for the banner heading and body change too. Only rows that still carry the old seeded text change
-- (an Admin edit is kept). Idempotent: a second run matches nothing. The other 30 Nov Home / brand page keys have no CMS row.
-- home.assistant_label is no longer shown (rows left as they are); home.help_me_choose (the CTA) is unchanged.
BEGIN;
UPDATE lg_cms_content SET value = 'Hulp nodig bij het kiezen?', updated_at = now()
WHERE key = 'home.assistant_title' AND locale = 'nl' AND value = 'Vind het perfecte cadeau';
UPDATE lg_cms_content SET value = 'Need help choosing a gift?', updated_at = now()
WHERE key = 'home.assistant_title' AND locale = 'en' AND value = 'Find the perfect gift';
UPDATE lg_cms_content SET value = 'Kies een gelegenheid en vertel waar de ander van houdt. Wij zoeken er lokale cadeaus bij.', updated_at = now()
WHERE key = 'home.assistant_body' AND locale = 'nl' AND value = 'Beantwoord een paar korte vragen en wij stellen cadeaus voor die passen.';
UPDATE lg_cms_content SET value = 'Pick an occasion and tell us what they like. We’ll suggest local gifts that fit.', updated_at = now()
WHERE key = 'home.assistant_body' AND locale = 'en' AND value = 'Answer a few simple questions and we’ll suggest gifts that fit.';
COMMIT;

-- ===== 250_local_tips_google_place.sql
-- 250: "Suggest a Local Favourite" redesign (client brief 06, 30 Nov 2026).
-- A tip picked from the Google search keeps its Google Place ID and address for the admin team (Admin -> Early access -> Recommendations
-- shows the address and a Google Maps link). Manual tips leave both empty. Additive only; the app stores tips without them until applied.
ALTER TABLE lg_local_tips ADD COLUMN IF NOT EXISTS google_place_id text;
ALTER TABLE lg_local_tips ADD COLUMN IF NOT EXISTS address text;

-- ===== 251_discover_themes.sql
-- 251: Discover theme circles (client brief 04 "Discover / Theme circles", 30 Nov 2026). Idempotent.
-- A theme is a round circle at the top of Discover for ONE region (areas.id). Tapping it opens a full-screen sequence of photo posts.
-- Each post is one existing photo of one Gift (gifts.images / gifts.image_url, no new upload) with its own headline, optional short text
-- and text position. Admin orders the posts freely across Gifts and businesses. Publicly a post only shows while its Gift is LIVE and
-- discoverable, the photo is still on the Gift and the business is in the theme's region; a theme only shows while it has >= 1 such post.

CREATE TABLE IF NOT EXISTS discover_themes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id        uuid NOT NULL REFERENCES areas(id) ON DELETE RESTRICT,
  name_nl        text NOT NULL CHECK (length(btrim(name_nl)) BETWEEN 1 AND 40),
  name_en        text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 40),
  thumbnail_url  text,
  -- Ring colour; NULL = follow the category of the theme's Gifts.
  category       text CHECK (category IS NULL OR category IN ('shops', 'eat_drink', 'experiences', 'services_care')),
  published      boolean NOT NULL DEFAULT false,
  sort_order     integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discover_themes_area_idx ON discover_themes (area_id, published, sort_order);

CREATE TABLE IF NOT EXISTS discover_theme_posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  theme_id        uuid NOT NULL REFERENCES discover_themes(id) ON DELETE CASCADE,
  gift_id         uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  photo_url       text NOT NULL CHECK (length(btrim(photo_url)) > 0),   -- one of the Gift's own photos
  headline_nl     text CHECK (headline_nl IS NULL OR length(headline_nl) <= 80),   -- NULL = the Gift name
  headline_en     text CHECK (headline_en IS NULL OR length(headline_en) <= 80),
  description_nl  text CHECK (description_nl IS NULL OR length(description_nl) <= 160),
  description_en  text CHECK (description_en IS NULL OR length(description_en) <= 160),
  text_position   text NOT NULL DEFAULT 'bottom_left' CHECK (text_position IN ('bottom_left', 'top_left')),
  sort_order      integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discover_theme_posts_order_idx ON discover_theme_posts (theme_id, sort_order);
CREATE INDEX IF NOT EXISTS discover_theme_posts_gift_idx ON discover_theme_posts (gift_id);

CREATE OR REPLACE FUNCTION discover_themes_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS discover_themes_touch ON discover_themes;
CREATE TRIGGER discover_themes_touch BEFORE UPDATE ON discover_themes FOR EACH ROW EXECUTE FUNCTION discover_themes_touch();
DROP TRIGGER IF EXISTS discover_theme_posts_touch ON discover_theme_posts;
CREATE TRIGGER discover_theme_posts_touch BEFORE UPDATE ON discover_theme_posts FOR EACH ROW EXECUTE FUNCTION discover_themes_touch();

-- Server-side only (service role), like the other Admin-curated tables.
ALTER TABLE discover_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE discover_theme_posts ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE discover_themes IS 'Discover theme circles per region (areas.id). Shown publicly only while published and holding >= 1 available post.';
COMMENT ON TABLE discover_theme_posts IS 'One photo of one Gift as a post in a theme, in Admin order. Hidden automatically while the Gift is not LIVE / not in the region / the photo was removed.';

-- ===== 253_google_place_links.sql
-- ============================================================
-- Migration: 253_google_place_links
-- Google listing links (client answer 4, 30 Nov 2026): "Link automatically, provided the business name, address and other relevant details
-- sufficiently match. If uncertain, do not link. Admin must be able to approve or reject connections. Rejected connections must not be
-- automatically recreated."
--
-- One row per (location, Google Place ID) that was ever linked, suggested or decided:
--   status   auto      linked automatically (name AND address / distance matched); used on the Store Page
--            approved  linked or confirmed by Admin; used on the Store Page
--            pending   uncertain match (only the name or only the address matched): NOT used, waits for Admin
--            rejected  Admin: wrong listing; never used and never linked automatically again for this location
--            unlinked  Admin removed the link (or replaced it); never linked automatically again for this location
--   source   auto (found by the automatic search) | business (picked by the business at registration) | admin (picked by Admin)
-- At most one auto / approved row per location. locations.google_place_id stays as it is and mirrors the Admin-approved link.
-- google_name / google_address / distance_m / match_* are the evidence Admin saw when deciding (the Store Page reads Google live).
-- Nothing existing is changed: a location that already has locations.google_place_id gets its row the first time its Store Page is opened
-- (checked with the same matching rule; a listing that does not clearly match becomes 'pending' instead of being shown).
-- Safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS location_google_links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id    uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  place_id       text NOT NULL,
  status         text NOT NULL,
  source         text NOT NULL DEFAULT 'auto',
  google_name    text,
  google_address text,
  distance_m     integer,
  match_score    numeric(4, 3),
  match_reason   text,
  decided_by     uuid,
  decided_at     timestamptz,
  decision_note  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT location_google_links_status_check CHECK (status IN ('auto', 'approved', 'pending', 'rejected', 'unlinked')),
  CONSTRAINT location_google_links_source_check CHECK (source IN ('auto', 'business', 'admin')),
  CONSTRAINT location_google_links_place_unique UNIQUE (location_id, place_id)
);

COMMENT ON TABLE location_google_links IS 'Google listing links per location (migration 253): automatic, Admin-approved, pending, rejected or unlinked. Rejected / unlinked Place IDs are never linked automatically again.';

-- one live link per location
CREATE UNIQUE INDEX IF NOT EXISTS uq_location_google_links_active ON location_google_links (location_id) WHERE status IN ('auto', 'approved');
CREATE INDEX IF NOT EXISTS idx_location_google_links_status ON location_google_links (status, updated_at DESC);

ALTER TABLE location_google_links ENABLE ROW LEVEL SECURITY;

-- ===== 254_self_reveal_recipient.sql
-- 254_self_reveal_recipient.sql
--
-- Checkout brief 02 (30 Nov 2026), Receive Yourself (Zelf ontvangen) + optional Gift Reveal.
--
-- The buyer keeps the Gift (ownership, QR code, Gift code, redemption). When a Gift Reveal is added, Step 3 asks for the Reveal
-- recipient's name and email, and after payment that person gets ONE email with the Reveal-only link (/reveal-share/<token>, migration
-- 236). These columns are deliberately separate from recipient_name / recipient_email: those mean "the person who owns the Gift" for a
-- Gift sent to someone else, and are used for claiming. The Reveal recipient never owns, claims or redeems anything.
--
--   lg_checkout_intents.reveal_recipient_name / _email   collected on Step 3 (Self Receive + Gift Reveal only)
--   gift_instances.reveal_recipient_name / _email        frozen at issue
--   gift_instances.reveal_share_sent_at                  set when the Reveal email is handed to the mail provider (sent once)
--   gift_instances.reveal_share_opened_at                first time the Reveal recipient opened the link from that email. This is the
--                                                        Reveal only: the Gift's own revealed_at / delivered_at are never touched.
--
-- Safe to re-run. The backend tolerates this migration not being applied yet (Step 3 then works as before, without the email).

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS reveal_recipient_name text;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS reveal_recipient_email text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_recipient_name text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_recipient_email text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_sent_at timestamptz;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_opened_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_reveal_recipient_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_reveal_recipient_check
      CHECK ((reveal_recipient_name IS NULL OR char_length(reveal_recipient_name) <= 80)
         AND (reveal_recipient_email IS NULL OR (char_length(reveal_recipient_email) <= 254 AND reveal_recipient_email LIKE '%_@_%')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_reveal_recipient_check') THEN
    -- a Gift sent to someone else never has a separate Reveal recipient (its recipient owns the Gift)
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_reveal_recipient_check
      CHECK ((reveal_recipient_name IS NULL AND reveal_recipient_email IS NULL) OR is_gift = false);
  END IF;
END $$;

COMMENT ON COLUMN lg_checkout_intents.reveal_recipient_name IS 'Self Receive + Gift Reveal: name of the person who gets the Reveal-only email (no ownership).';
COMMENT ON COLUMN lg_checkout_intents.reveal_recipient_email IS 'Self Receive + Gift Reveal: email of the person who gets the Reveal-only email (no ownership).';
COMMENT ON COLUMN gift_instances.reveal_recipient_name IS 'Self Receive + Gift Reveal: Reveal recipient name, frozen at issue. Never an owner of the Gift.';
COMMENT ON COLUMN gift_instances.reveal_recipient_email IS 'Self Receive + Gift Reveal: Reveal recipient email, frozen at issue. Never used for claiming.';
COMMENT ON COLUMN gift_instances.reveal_share_sent_at IS 'When the Reveal-only email was sent to reveal_recipient_email (sent once).';
COMMENT ON COLUMN gift_instances.reveal_share_opened_at IS 'First time the Reveal recipient opened the Reveal-only link from that email. Reveal only, not the Gift.';
