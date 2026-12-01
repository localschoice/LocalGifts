-- Deploy 1 Dec 2026 (part 1): migrations 258, 259, 262, 263. Run in the Supabase SQL editor, in this order. Each part is safe to re-run.

-- ===== 258_haarlem_sixteen_places.sql
-- ============================================================
-- Migration: 258_haarlem_sixteen_places
-- Client brief 1 Dec 2026 (#2 "Location & distance selector"): Regio Haarlem has exactly 16 places - Aerdenhout, Bentveld,
-- Bloemendaal, Driehuis, Haarlem, Halfweg, Heemstede, IJmuiden, Overveen, Santpoort-Noord, Santpoort-Zuid, Spaarndam, Velserbroek,
-- Vogelenzang, Zandvoort, Zwanenburg. Migration 252 also added Bennebroek, Vijfhuizen, Velsen-Zuid and Velsen-Noord; they are switched
-- off here (is_active = false), never deleted: ids, coordinates and the region link stay, so Admin can switch one on again later and
-- nothing that points at them breaks.
-- Live check 1 Dec 2026 (read-only): no location, customer preference or delivery area points at these four places.
-- Safe to re-run; the 16 places and every other region are not touched.
-- ============================================================

UPDATE cities c SET is_active = false
FROM areas a
WHERE a.id = c.area_id
  AND a.slug = 'haarlem-coast'
  AND c.name IN ('Bennebroek', 'Vijfhuizen', 'Velsen-Zuid', 'Velsen-Noord')
  AND c.is_active IS DISTINCT FROM false;


-- ===== 259_stories_collections_video.sql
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


-- ===== 262_redemption_balance_changed.sql
-- #11 Business Redemption Confirmation (1 Dec 2026): duplicate protection.
-- The staff app now sends the balance its confirmation was based on; a redemption against a balance that another redemption already
-- changed is refused with reject_reason 'balance_changed' (services/lg.scan.service.js). This only widens the audit column's check.
-- Until this runs, the service stores such a refusal as 'invalid_status' instead, so nothing breaks before it is applied.
BEGIN;

ALTER TABLE gift_redemptions DROP CONSTRAINT IF EXISTS gift_redemptions_reject_reason_check;
ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
  CHECK (reject_reason IS NULL OR reject_reason IN (
    'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable', 'refund_locked',
    'balance_changed'
  ));

COMMIT;

NOTIFY pgrst, 'reload schema';


-- ===== 263_wishlist.sql
-- 263: Likes & Wishlist V3 FINAL (client package 1 Dec 2026).
-- One Wishlist per customer account (stable id, so a later Invite can reference it), at most nine wishes, and a secure share link.
--   * lg_wishlists        one row per customer (created on the first wish).
--   * lg_wishlist_items   one wish. Choice ('choice') = one wish per business (location), no amount; gift_id is the source Gift the
--                         customer wished from (its Like stays linked). Surprise ('surprise') = one wish per Gift id. Both may coexist.
--   * lg_wishlist_shares  share tokens. At most one active token per Wishlist; a revoked token never becomes active again, re-sharing
--                         creates a new token.
--   * lg_wishlist_put()   adds a wish (optionally replacing one) and likes its source Gift in ONE transaction, under a row lock on the
--                         Wishlist, so the nine-item cap and uniqueness hold for concurrent requests too.
-- Server-side only (service role), like the other customer tables (likes, 054). Idempotent: every statement can run twice.
BEGIN;

CREATE TABLE IF NOT EXISTS lg_wishlists (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid        NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lg_wishlist_items (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id uuid        NOT NULL REFERENCES lg_wishlists(id) ON DELETE CASCADE,
  kind        text        NOT NULL CHECK (kind IN ('choice', 'surprise')),
  location_id uuid        NOT NULL,
  gift_id     uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_wishlist_items_choice   ON lg_wishlist_items (wishlist_id, location_id) WHERE kind = 'choice';
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_wishlist_items_surprise ON lg_wishlist_items (wishlist_id, gift_id)     WHERE kind = 'surprise';
CREATE INDEX IF NOT EXISTS idx_lg_wishlist_items_list ON lg_wishlist_items (wishlist_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_wishlist_items_gift ON lg_wishlist_items (gift_id);

-- The nine-item cap, also for writes that do not go through lg_wishlist_put: the Wishlist row is locked first, so two concurrent
-- inserts into the same list are counted one after the other.
CREATE OR REPLACE FUNCTION lg_wishlist_items_cap() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM lg_wishlists WHERE id = NEW.wishlist_id FOR UPDATE;
  IF (SELECT count(*) FROM lg_wishlist_items WHERE wishlist_id = NEW.wishlist_id) >= 9 THEN
    RAISE EXCEPTION 'wishlist_full' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS lg_wishlist_items_cap ON lg_wishlist_items;
CREATE TRIGGER lg_wishlist_items_cap BEFORE INSERT ON lg_wishlist_items FOR EACH ROW EXECUTE FUNCTION lg_wishlist_items_cap();

CREATE TABLE IF NOT EXISTS lg_wishlist_shares (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id uuid        NOT NULL REFERENCES lg_wishlists(id) ON DELETE CASCADE,
  token       text        NOT NULL UNIQUE CHECK (char_length(token) >= 32),
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_wishlist_shares_active ON lg_wishlist_shares (wishlist_id) WHERE revoked_at IS NULL;

-- A revoked link never works again: its token and revocation are frozen.
CREATE OR REPLACE FUNCTION lg_wishlist_shares_freeze() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.token IS DISTINCT FROM OLD.token OR NEW.wishlist_id IS DISTINCT FROM OLD.wishlist_id THEN
    RAISE EXCEPTION 'wishlist share token is immutable';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'a revoked wishlist share is immutable';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS lg_wishlist_shares_freeze ON lg_wishlist_shares;
CREATE TRIGGER lg_wishlist_shares_freeze BEFORE UPDATE ON lg_wishlist_shares FOR EACH ROW EXECUTE FUNCTION lg_wishlist_shares_freeze();

-- Add a wish (p_replace_item_id: replace that wish of the same list instead) and like its source Gift, atomically.
-- Returns jsonb { status: 'added' | 'exists' | 'full' | 'replace_not_found', item_id, replaced_item_id, liked_new }.
CREATE OR REPLACE FUNCTION lg_wishlist_put(
  p_customer_id     uuid,
  p_kind            text,
  p_location_id     uuid,
  p_gift_id         uuid,
  p_replace_item_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wishlist uuid;
  v_existing uuid;
  v_item     uuid;
  v_liked    integer := 0;
BEGIN
  IF p_kind NOT IN ('choice', 'surprise') THEN
    RAISE EXCEPTION 'invalid wish kind %', p_kind;
  END IF;

  INSERT INTO lg_wishlists (customer_id) VALUES (p_customer_id) ON CONFLICT (customer_id) DO NOTHING;
  SELECT id INTO v_wishlist FROM lg_wishlists WHERE customer_id = p_customer_id FOR UPDATE;

  SELECT id INTO v_existing FROM lg_wishlist_items
  WHERE wishlist_id = v_wishlist AND kind = p_kind
    AND ((p_kind = 'choice' AND location_id = p_location_id) OR (p_kind = 'surprise' AND gift_id = p_gift_id))
  LIMIT 1;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'exists', 'item_id', v_existing, 'replaced_item_id', NULL, 'liked_new', false);
  END IF;

  IF p_replace_item_id IS NOT NULL THEN
    DELETE FROM lg_wishlist_items WHERE id = p_replace_item_id AND wishlist_id = v_wishlist;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'replace_not_found', 'item_id', NULL, 'replaced_item_id', NULL, 'liked_new', false);
    END IF;
  END IF;

  IF (SELECT count(*) FROM lg_wishlist_items WHERE wishlist_id = v_wishlist) >= 9 THEN
    RETURN jsonb_build_object('status', 'full', 'item_id', NULL, 'replaced_item_id', NULL, 'liked_new', false);
  END IF;

  INSERT INTO lg_wishlist_items (wishlist_id, kind, location_id, gift_id)
  VALUES (v_wishlist, p_kind, p_location_id, p_gift_id)
  RETURNING id INTO v_item;

  INSERT INTO likes (customer_id, entity_type, entity_id) VALUES (p_customer_id, 'gift', p_gift_id)
  ON CONFLICT (customer_id, entity_type, entity_id) DO NOTHING;
  GET DIAGNOSTICS v_liked = ROW_COUNT;

  UPDATE lg_wishlists SET updated_at = now() WHERE id = v_wishlist;

  RETURN jsonb_build_object('status', 'added', 'item_id', v_item, 'replaced_item_id', p_replace_item_id, 'liked_new', v_liked > 0);
END $$;

ALTER TABLE lg_wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_wishlist_shares ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON lg_wishlists, lg_wishlist_items, lg_wishlist_shares FROM anon, authenticated;
GRANT ALL ON lg_wishlists, lg_wishlist_items, lg_wishlist_shares TO service_role;
REVOKE EXECUTE ON FUNCTION public.lg_wishlist_put(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_wishlist_put(uuid, text, uuid, uuid, uuid) TO service_role;

COMMENT ON TABLE lg_wishlists IS 'One Wishlist per customer (Likes & Wishlist V3, 1 Dec 2026). Stable id for future references (Invite).';
COMMENT ON TABLE lg_wishlist_items IS 'At most nine wishes per Wishlist. choice = one per business (location_id), gift_id = source Gift; surprise = one per gift_id.';
COMMENT ON TABLE lg_wishlist_shares IS 'Wishlist share links: one active token per Wishlist; revoked tokens never revive, re-sharing creates a new token.';

-- V3 copy (binding NL/EN): the bottom tab reads "Mijn Gifts" in Dutch. Only the old LG CMS value changes; a second run matches nothing.
UPDATE lg_cms_content SET value = 'Mijn Gifts', updated_at = now()
WHERE key = 'nav.tab.gift' AND locale = 'nl' AND value = 'Mijn Cadeaus';

COMMIT;

NOTIFY pgrst, 'reload schema';

