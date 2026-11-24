-- 24 Nov 2026 deploy: migrations 237 (Gift usage options), 238 (Home carousels), 239 (business logo). Run once in the Supabase SQL editor, BEFORE the backend deploy. All three are idempotent.

-- ===== 237_gift_usage_options.sql =====
-- 237_gift_usage_options.sql
--
-- Client correction #34 / #40 (24 Nov 2026, original Task 08 brief): "Waar te gebruiken?" per Gift. Four usage options, the same four as the
-- Business Preferences "Uitvoering" group (give3_options kind 'service', migration 235):
--   on_site   In de zaak / At the business
--   pickup    Afhalen / Pickup              (a usage option only: no ordering or reservation feature)
--   delivery  Bezorgen / Delivery           (separate from at_home)
--   at_home   Aan huis / At the customer's location
-- Business Preferences decide which options a business may offer; the business ticks per Gift which ones apply (Gift Maker step 2); only the
-- ticked options are shown on the consumer Gift page. NULL = not set yet (the Gift page then falls back to the business-wide setting).
-- The server checks the choice against the business's own preferences (services/business.lg.service.js).
--
-- Safe to re-run. Apply BEFORE deploying the backend that writes the column.

ALTER TABLE gifts ADD COLUMN IF NOT EXISTS usage_options text[];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gifts_usage_options_check') THEN
    ALTER TABLE gifts ADD CONSTRAINT gifts_usage_options_check
      CHECK (usage_options IS NULL OR usage_options <@ ARRAY['on_site', 'pickup', 'delivery', 'at_home']::text[]);
  END IF;
END $$;

COMMENT ON COLUMN gifts.usage_options IS 'Waar te gebruiken? per Gift: subset of on_site | pickup | delivery | at_home, within the business''s own preferences. NULL = not set.';

-- ===== 238_home_carousels.sql =====
-- 238: Homepage Gift carousels (#37, client 24 Nov 2026). Idempotent.
-- Exactly two horizontal rows on Home: one seasonal "Verras iemand met [gelegenheid]" row and one evergreen
-- "Cadeaus om blij van te worden" row. Admin picks LIVE Gifts per carousel and orders them by hand. Seasonal rows carry a yearly
-- MM-DD window (may wrap over New Year); the row whose window contains today's Amsterdam date is shown, so the occasion changes
-- automatically. Only ONE evergreen row can exist. Public reads only ever show linked Gifts that pass the existing Discover
-- eligibility (same rule as the occasion pages, migration 229). Discover / Give ranking untouched.

CREATE TABLE IF NOT EXISTS home_carousels (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                  text NOT NULL CHECK (kind IN ('seasonal', 'evergreen')),                  -- immutable (trigger below)
  key                   text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9][a-z0-9-]{1,48}$'),          -- immutable (trigger below)
  title_nl              text NOT NULL CHECK (length(btrim(title_nl)) > 0),
  title_en              text NOT NULL CHECK (length(btrim(title_en)) > 0),
  subtitle_nl           text,
  subtitle_en           text,
  see_all_href          text NOT NULL DEFAULT '/discover' CHECK (see_all_href ~ '^/([^/].*)?$'),
  background_image_url  text,
  starts_md             text CHECK (starts_md IS NULL OR starts_md ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  ends_md               text CHECK (ends_md IS NULL OR ends_md ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  active                boolean NOT NULL DEFAULT false,
  display_order         integer NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  -- A seasonal row always has its window; the evergreen row never has one.
  CONSTRAINT home_carousels_window_by_kind CHECK (
    (kind = 'seasonal' AND starts_md IS NOT NULL AND ends_md IS NOT NULL)
    OR (kind = 'evergreen' AND starts_md IS NULL AND ends_md IS NULL)
  )
);

-- Only one evergreen carousel can exist (the client spec: exactly two rows on Home).
CREATE UNIQUE INDEX IF NOT EXISTS home_carousels_one_evergreen ON home_carousels (kind) WHERE kind = 'evergreen';

CREATE TABLE IF NOT EXISTS home_carousel_gifts (
  carousel_id  uuid NOT NULL REFERENCES home_carousels(id) ON DELETE CASCADE,
  gift_id      uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (carousel_id, gift_id)
);
CREATE INDEX IF NOT EXISTS home_carousel_gifts_order_idx ON home_carousel_gifts (carousel_id, sort_order);

-- key and kind never change once created; updated_at follows every edit.
CREATE OR REPLACE FUNCTION home_carousels_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.key <> OLD.key THEN RAISE EXCEPTION 'home_carousels.key is immutable'; END IF;
  IF NEW.kind <> OLD.kind THEN RAISE EXCEPTION 'home_carousels.kind is immutable'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS home_carousels_immutable ON home_carousels;
CREATE TRIGGER home_carousels_immutable BEFORE UPDATE ON home_carousels
  FOR EACH ROW EXECUTE FUNCTION home_carousels_immutable();

-- Server-side only (service role), like the other Give Admin tables.
ALTER TABLE home_carousels ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_carousel_gifts ENABLE ROW LEVEL SECURITY;

-- Launch set: the evergreen row and the Christmas season (15 Nov - 26 Dec, background = the client's garland image). Both start
-- without Gifts, so Home hides them until Admin links LIVE Gifts. Seeding never overwrites rows Admin already edited.
INSERT INTO home_carousels (kind, key, title_nl, title_en, subtitle_nl, subtitle_en, see_all_href, background_image_url, starts_md, ends_md, active, display_order) VALUES
  ('evergreen', 'blij', 'Cadeaus om blij van te worden', 'Gifts to make someone happy', 'Ontdek onze selectie van lokale cadeaus.', 'Discover our selection of local gifts.', '/discover', NULL, NULL, NULL, true, 100),
  ('seasonal', 'kerst', 'Verras iemand met kerst', 'Surprise someone this Christmas', 'Bijzondere cadeaus voor dit moment, gewoon uit de buurt.', 'Special gifts for this moment, right from your neighbourhood.', '/give/occasions/kerst', '/home/carousel-kerst.jpg', '11-15', '12-26', true, 10)
ON CONFLICT DO NOTHING;

COMMENT ON TABLE home_carousels IS '#37 Homepage carousels: one seasonal row (MM-DD window, Amsterdam) + one evergreen row; key/kind immutable. Only eligible LIVE linked Gifts are shown publicly.';

-- ===== 239_location_logo.sql =====
-- 239: Business logo on the Store Page (#3, client 24 Nov 2026). Idempotent.
-- The business uploads a logo; it is only shown publicly after Admin approval. Admin can approve, reject (with a reason) or set /
-- replace / remove the logo directly (override). `logo_url` = the approved, public logo; `logo_pending_url` = the upload waiting for
-- review. A new upload never replaces the live logo until it is approved.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_pending_url text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_status text NOT NULL DEFAULT 'none';
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_review_note text;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_reviewed_at timestamptz;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS logo_submitted_at timestamptz;

DO $$ BEGIN
  ALTER TABLE locations ADD CONSTRAINT locations_logo_status_check CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS locations_logo_pending_idx ON locations (logo_submitted_at) WHERE logo_status = 'pending';

COMMENT ON COLUMN locations.logo_url IS '#3: the approved public Store Page logo (Admin-approved or Admin-set).';
COMMENT ON COLUMN locations.logo_pending_url IS '#3: a business-uploaded logo waiting for Admin review; never public.';
