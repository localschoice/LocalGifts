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
