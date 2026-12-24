-- 273_kids_family.sql
-- LocalGifts for Kids, phase 2: family + child mode (client handoff V2.0 sections 1.2, P04, P05, P08, P09, P10, P16, P17;
-- client answers 10 Dec 2026). Nothing here changes the regular app. The endpoints that use these tables stay off until Kids is on
-- AND the backend env KIDS_CHILD_PROFILES_ENABLED=1 (client: privacy review before child profiles are activated).
--
-- lg_child_profiles          a child profile created by an adult account (parent_user_id = the Supabase auth user id the customer
--                            endpoints use). Nickname, preset avatar, age band, optional day/month birthday, manually set interests.
--                            No email, password, exact date of birth, photo or location. Soft delete (deleted_at); on delete the
--                            server also blanks the personal fields, revokes sessions and removes wishes/places/drafts/assignments.
--                            At most 8 active profiles per adult.
-- lg_child_sessions          child mode on a device. The server hands out an opaque random token once; only its SHA-256 hash is
--                            stored here, with a 12 hour expiry and revoked_at. The device holds no adult credential in child mode.
-- lg_child_intents           a protected action the child started (exit, checkout a draft, use a Gift, ...). Short-lived (15 min),
--                            single use. After a full adult sign-in the server resolves it into a path it builds itself (never a
--                            client-supplied URL) and revokes the child session.
-- lg_child_wishes            the child's own wishes (Kids-eligible Gifts only, checked by the server on add).
-- lg_child_places            the child's own saved places (locations with Kids-eligible Gifts only).
-- lg_child_drafts            surprise drafts a child prepares; never a payment commitment (the adult buys through the regular flow).
--                            Phase 3 adds the kinds 'card' and 'invitation'. At most 30 per child.
-- lg_child_gift_assignments  which child an adult's own Gift is shown to. Display only: no ownership, balance or redemption change,
--                            ever. One assignment per Gift instance.
--
-- Why separate child tables and not a child_id column on lg_wishlist_items / likes: the existing rows are per customer account with
-- per-account uniqueness (one wishlist per customer, nine-item cap, one wish per location / Gift) and are coupled to Likes and the
-- shared wishlist link. A child_id there would change those uniqueness rules and could leak a child's items into the adult's shared
-- list. Narrow child tables keep every adult row and rule untouched and make "delete the child" a clean delete.
--
-- Server-side only: RLS is enabled with no policies, so only the service role (the backend) can read or write. Idempotent.

CREATE OR REPLACE FUNCTION lg_child_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ── profiles ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_profiles (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_user_id  uuid        NOT NULL,
  nickname        text        NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 24),
  avatar_key      text        NOT NULL CHECK (avatar_key IN ('fox', 'bear', 'rabbit', 'owl', 'cat', 'dog', 'lion', 'panda')),
  age_band        text        NOT NULL CHECK (age_band IN ('0-3', '4-6', '7-9', '10-12', '13-17')),
  birthday_day    smallint,
  birthday_month  smallint,
  interests       text[]      NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  -- both or neither; day valid for the month (29 February allowed: in a non-leap year the 28th is used, client answer 7)
  CONSTRAINT lg_child_profiles_birthday_pair CHECK ((birthday_day IS NULL) = (birthday_month IS NULL)),
  CONSTRAINT lg_child_profiles_birthday_valid CHECK (
    birthday_month IS NULL OR (
      birthday_month BETWEEN 1 AND 12 AND birthday_day >= 1 AND birthday_day <=
        CASE WHEN birthday_month = 2 THEN 29 WHEN birthday_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END
    )
  ),
  CONSTRAINT lg_child_profiles_interests_max CHECK (coalesce(array_length(interests, 1), 0) <= 12)
);
CREATE INDEX IF NOT EXISTS idx_lg_child_profiles_parent ON lg_child_profiles (parent_user_id) WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_lg_child_profiles_updated_at ON lg_child_profiles;
CREATE TRIGGER trg_lg_child_profiles_updated_at BEFORE UPDATE ON lg_child_profiles
  FOR EACH ROW EXECUTE FUNCTION lg_child_touch_updated_at();

-- At most 8 active profiles per adult, also for concurrent inserts (the advisory lock serialises inserts of one adult).
CREATE OR REPLACE FUNCTION lg_child_profiles_cap() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('lg_child_profiles:' || NEW.parent_user_id::text));
  IF (SELECT count(*) FROM lg_child_profiles WHERE parent_user_id = NEW.parent_user_id AND deleted_at IS NULL) >= 8 THEN
    RAISE EXCEPTION 'child_limit_reached' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_lg_child_profiles_cap ON lg_child_profiles;
CREATE TRIGGER trg_lg_child_profiles_cap BEFORE INSERT ON lg_child_profiles
  FOR EACH ROW EXECUTE FUNCTION lg_child_profiles_cap();

-- ── child-mode sessions ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_sessions (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_user_id  uuid        NOT NULL,
  child_id        uuid        NOT NULL REFERENCES lg_child_profiles(id) ON DELETE CASCADE,
  token_hash      text        NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_child_sessions_child ON lg_child_sessions (child_id);
CREATE INDEX IF NOT EXISTS idx_lg_child_sessions_parent_created ON lg_child_sessions (parent_user_id, created_at DESC);

-- ── protected-action intents ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_intents (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_session_id  uuid        NOT NULL REFERENCES lg_child_sessions(id) ON DELETE CASCADE,
  action            text        NOT NULL CHECK (action IN ('exit', 'checkout_draft', 'use_gift', 'manage_wishes', 'switch_profile', 'external_link')),
  object_id         uuid,
  expires_at        timestamptz NOT NULL,
  used_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_child_intents_session_created ON lg_child_intents (child_session_id, created_at DESC);

-- ── wishes / places ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_wishes (
  child_id    uuid        NOT NULL REFERENCES lg_child_profiles(id) ON DELETE CASCADE,
  gift_id     uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_lg_child_wishes UNIQUE (child_id, gift_id)
);

CREATE TABLE IF NOT EXISTS lg_child_places (
  child_id     uuid        NOT NULL REFERENCES lg_child_profiles(id) ON DELETE CASCADE,
  location_id  uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_lg_child_places UNIQUE (child_id, location_id)
);

-- ── drafts ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_drafts (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id       uuid        NOT NULL REFERENCES lg_child_profiles(id) ON DELETE CASCADE,
  kind           text        NOT NULL CHECK (kind IN ('surprise')),
  gift_id        uuid        REFERENCES gifts(id) ON DELETE SET NULL,
  amount_cents   integer     CHECK (amount_cents IS NULL OR amount_cents > 0),
  recipient_key  text        CHECK (recipient_key IS NULL OR char_length(recipient_key) <= 40),
  occasion_key   text        CHECK (occasion_key IS NULL OR char_length(occasion_key) <= 40),
  card_text      text        CHECK (card_text IS NULL OR char_length(card_text) <= 300),
  status         text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'handed_to_adult')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_child_drafts_child ON lg_child_drafts (child_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_lg_child_drafts_updated_at ON lg_child_drafts;
CREATE TRIGGER trg_lg_child_drafts_updated_at BEFORE UPDATE ON lg_child_drafts
  FOR EACH ROW EXECUTE FUNCTION lg_child_touch_updated_at();

CREATE OR REPLACE FUNCTION lg_child_drafts_cap() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('lg_child_drafts:' || NEW.child_id::text));
  IF (SELECT count(*) FROM lg_child_drafts WHERE child_id = NEW.child_id) >= 30 THEN
    RAISE EXCEPTION 'draft_limit_reached' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_lg_child_drafts_cap ON lg_child_drafts;
CREATE TRIGGER trg_lg_child_drafts_cap BEFORE INSERT ON lg_child_drafts
  FOR EACH ROW EXECUTE FUNCTION lg_child_drafts_cap();

-- ── Gift assignments (display only) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lg_child_gift_assignments (
  gift_instance_id  uuid        PRIMARY KEY REFERENCES gift_instances(id) ON DELETE CASCADE,
  child_id          uuid        NOT NULL REFERENCES lg_child_profiles(id) ON DELETE CASCADE,
  parent_user_id    uuid        NOT NULL,
  assigned_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lg_child_gift_assignments_child ON lg_child_gift_assignments (child_id);

-- ── row level security: no policies, service role only ──────────────────────
ALTER TABLE lg_child_profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_intents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_wishes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_places            ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_drafts            ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_child_gift_assignments  ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE lg_child_profiles IS 'Kids phase 2: child profile owned by an adult account (parent_user_id). Nickname, preset avatar, age band, optional day/month birthday, manual interests. No email, password, DOB, photo or location.';
COMMENT ON TABLE lg_child_sessions IS 'Kids phase 2: child-mode device session. Only the SHA-256 hash of the opaque token is stored; 12 h expiry; revoked on exit, gate or profile delete.';
COMMENT ON TABLE lg_child_intents IS 'Kids phase 2: protected action started in child mode, resolved once after a full adult sign-in into a server-built path. 15 min expiry.';
COMMENT ON TABLE lg_child_wishes IS 'Kids phase 2: a child''s own wishes. Separate from lg_wishlist_items so adult wishlist rules, Likes and share links stay untouched.';
COMMENT ON TABLE lg_child_places IS 'Kids phase 2: a child''s saved places. Separate from adult favourites.';
COMMENT ON TABLE lg_child_drafts IS 'Kids phase 2: surprise drafts prepared by a child. Never a payment commitment; the adult buys through the regular flow.';
COMMENT ON TABLE lg_child_gift_assignments IS 'Kids phase 2: display-only link of an adult''s own Gift to one child. Never changes ownership, balance or redemption.';

NOTIFY pgrst, 'reload schema';
-- 275: Shared Tag Mapping V2 (client workbook, 4 Dec 2026), the clearly safe part only. Idempotent; data only, no schema change.
--
-- The workbook's Cuisine tab lists Marokkaans / Moroccan and Fusion as owner-approved cuisines. Both are missing from give3_options.
-- They are added as cuisine rows (same parent as the other cuisines: refine_value 'good_food'), SWITCHED OFF, after the existing rows.
-- Nothing changes for customers or businesses until Admin switches them on (Admin > Gift options > Cuisines), which waits for the
-- client to confirm the final cuisine list (the workbook and the 11 Nov approved list differ).
-- Nothing is renamed, merged, switched off or deleted. Existing rows (also a manually added 'moroccan' / 'fusion') are left untouched.

INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en, display_order, active)
SELECT 'cuisine', v.key, p.id, v.label_nl, v.label_en,
       (SELECT COALESCE(max(display_order), 0) FROM give3_options WHERE kind = 'cuisine') + v.pos,
       false
  FROM (VALUES ('moroccan', 'Marokkaans', 'Moroccan', 1),
               ('fusion',   'Fusion',     'Fusion',   2)) AS v(key, label_nl, label_en, pos)
  JOIN give3_options p ON p.kind = 'refine_value' AND p.key = 'good_food'
 WHERE NOT EXISTS (SELECT 1 FROM give3_options o WHERE o.kind = 'cuisine' AND o.key = v.key)
ON CONFLICT (kind, key) DO NOTHING;

-- Check: SELECT key, label_nl, label_en, active, display_order FROM give3_options WHERE kind = 'cuisine' ORDER BY display_order;
