-- 259: Ontdek story circles (#6), shoppable collections (#10) and one optional business video per Gift (#9). Client brief 1 Dec 2026.
-- Idempotent. Builds on migration 251 (discover_themes / discover_theme_posts).
--
-- Stories (#6): category may be 'mixed' (purple indicator, not a main category); the circle cover is one chosen photo slide (default: the
-- first photo); text overlays sit bottom left or top RIGHT (top_left rows move to top_right); content_version is bumped when a slide is
-- added / replaced (content update) or by Admin "Reset now" (manual), so every visitor's locally saved viewing status starts fresh;
-- last_reset_at / last_reset_type show the last global reset in Admin. A slide is a photo or the Gift's video (media_type).
-- Collections (#10): each story has a collection page with a public URL (slug), short description and its own ordered Gift list
-- (discover_theme_gifts, seeded from the slides' Gifts). Only published (active) stories have a public collection.
-- Video (#9): gifts.video_url = the Gift's one optional video (reviewed like the photos once the Gift is live); gift_media_videos = every
-- business video the server validated (MP4, <= 15 s, <= 20 MB), stored in the existing private `gift-videos` bucket.

-- ─── Stories ─────────────────────────────────────────────────────────────────
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS description_nl text;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS description_en text;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS cover_post_id uuid;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS last_reset_at timestamptz;
ALTER TABLE discover_themes ADD COLUMN IF NOT EXISTS last_reset_type text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_themes_description_len') THEN
    ALTER TABLE discover_themes ADD CONSTRAINT discover_themes_description_len
      CHECK ((description_nl IS NULL OR length(description_nl) <= 200) AND (description_en IS NULL OR length(description_en) <= 200));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_themes_reset_type') THEN
    ALTER TABLE discover_themes ADD CONSTRAINT discover_themes_reset_type CHECK (last_reset_type IS NULL OR last_reset_type IN ('manual', 'content_update'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_themes_slug_format') THEN
    ALTER TABLE discover_themes ADD CONSTRAINT discover_themes_slug_format CHECK (slug IS NULL OR slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_themes_cover_post_fk') THEN
    ALTER TABLE discover_themes ADD CONSTRAINT discover_themes_cover_post_fk FOREIGN KEY (cover_post_id) REFERENCES discover_theme_posts(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Category: the four main categories or the purple mixed-theme indicator. The 251 inline CHECK is replaced (any name it got).
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'discover_themes'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) ILIKE '%category%' AND conname <> 'discover_themes_category_values'
  LOOP
    EXECUTE format('ALTER TABLE discover_themes DROP CONSTRAINT %I', c.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_themes_category_values') THEN
    ALTER TABLE discover_themes ADD CONSTRAINT discover_themes_category_values
      CHECK (category IS NULL OR category IN ('shops', 'eat_drink', 'experiences', 'services_care', 'mixed'));
  END IF;
END $$;

-- Public collection URL: a readable slug from the Dutch name, unique (a number is added for a repeated name). Existing rows only.
WITH base AS (
  SELECT id, created_at,
         COALESCE(NULLIF(btrim(regexp_replace(lower(translate(name_nl, 'áàäâãéèëêíìïîóòöôõúùüûçñ', 'aaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', '-', 'g'), '-'), ''), 'collectie') AS s
  FROM discover_themes WHERE slug IS NULL
), numbered AS (
  SELECT b.id, b.s,
         row_number() OVER (PARTITION BY b.s ORDER BY b.created_at, b.id)
           + (SELECT count(*) FROM discover_themes d WHERE d.slug IS NOT NULL AND (d.slug = b.s OR d.slug ~ ('^' || b.s || '-[0-9]+$'))) AS n
  FROM base b
)
UPDATE discover_themes t SET slug = CASE WHEN n.n = 1 THEN n.s ELSE n.s || '-' || n.n END
FROM numbered n WHERE t.id = n.id;
CREATE UNIQUE INDEX IF NOT EXISTS discover_themes_slug_key ON discover_themes (slug);

-- Slides: photo or video; text bottom left or top right.
ALTER TABLE discover_theme_posts ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'photo';
DO $$
DECLARE c record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_theme_posts_media_type_values') THEN
    ALTER TABLE discover_theme_posts ADD CONSTRAINT discover_theme_posts_media_type_values CHECK (media_type IN ('photo', 'video'));
  END IF;
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'discover_theme_posts'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) ILIKE '%text_position%' AND conname <> 'discover_theme_posts_text_position_values'
  LOOP
    EXECUTE format('ALTER TABLE discover_theme_posts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
UPDATE discover_theme_posts SET text_position = 'top_right' WHERE text_position = 'top_left';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'discover_theme_posts_text_position_values') THEN
    ALTER TABLE discover_theme_posts ADD CONSTRAINT discover_theme_posts_text_position_values CHECK (text_position IN ('bottom_left', 'top_right'));
  END IF;
END $$;

-- ─── Collections ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS discover_theme_gifts (
  theme_id    uuid NOT NULL REFERENCES discover_themes(id) ON DELETE CASCADE,
  gift_id     uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  sort_order  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (theme_id, gift_id)
);
CREATE INDEX IF NOT EXISTS discover_theme_gifts_order_idx ON discover_theme_gifts (theme_id, sort_order);
ALTER TABLE discover_theme_gifts ENABLE ROW LEVEL SECURITY;

-- Seed every story's collection with its slides' Gifts, in slide order (first appearance), once.
INSERT INTO discover_theme_gifts (theme_id, gift_id, sort_order)
SELECT theme_id, gift_id, (row_number() OVER (PARTITION BY theme_id ORDER BY first_sort, gift_id) * 10)::int
FROM (
  SELECT p.theme_id, p.gift_id, min(p.sort_order) AS first_sort
  FROM discover_theme_posts p
  WHERE NOT EXISTS (SELECT 1 FROM discover_theme_gifts g WHERE g.theme_id = p.theme_id)
  GROUP BY p.theme_id, p.gift_id
) s
ON CONFLICT DO NOTHING;

-- ─── Gift video ─────────────────────────────────────────────────────────────
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS video_url text;

CREATE TABLE IF NOT EXISTS gift_media_videos (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id       uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  url               text NOT NULL UNIQUE,
  storage_path      text NOT NULL,
  mime_type         text NOT NULL DEFAULT 'video/mp4',
  size_bytes        bigint,
  duration_seconds  numeric(6,2),
  status            text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready', 'failed')),
  error_code        text,
  validated_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gift_media_videos_location_idx ON gift_media_videos (location_id, created_at);
ALTER TABLE gift_media_videos ENABLE ROW LEVEL SECURITY;

COMMENT ON COLUMN discover_themes.content_version IS 'Bumped on a slide added / replaced (content update) and on Admin Reset now (manual): visitors'' saved viewing status for an older version is dropped.';
COMMENT ON TABLE discover_theme_gifts IS 'The Gifts of a story''s collection page, in Admin order. Publicly only LIVE Gifts of the story''s region are shown.';
COMMENT ON TABLE gift_media_videos IS 'Business Gift videos validated by the server (MP4, max 15 s, max 20 MB), private gift-videos bucket, played through signed links.';
