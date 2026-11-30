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
