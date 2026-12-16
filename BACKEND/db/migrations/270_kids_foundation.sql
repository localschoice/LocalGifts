-- 270_kids_foundation.sql
-- LocalGifts for Kids, phase 0 (client handoff V2.0, 7 Dec 2026; client answers 10 Dec 2026).
--
-- One platform, two worlds. Nothing here changes the regular app: Kids stays off until Admin switches it on.
--
-- gift_kids_reviews  per-Gift Kids classification + Admin review. A Gift is shown in Kids only with review_status 'approved';
--                    child_use_suitable = for a child's own use (Discover/Home), display_safe = may be shown to a child as a
--                    Gift for an adult (Give: flowers for grandma). Missing row = not in Kids. The shared tags only SUGGEST
--                    candidates; Admin approval is always required (client 10 Dec, point 5).
-- areas.kids_mode    per region: 'auto' (live once the threshold of approved Gifts / businesses is met), 'on' (Admin override),
--                    'off' (never). Global switch + threshold live in site_settings key 'kids' (no column).

CREATE TABLE IF NOT EXISTS gift_kids_reviews (
  gift_id             uuid        PRIMARY KEY REFERENCES gifts(id) ON DELETE CASCADE,
  review_status       text        NOT NULL DEFAULT 'uncertain' CHECK (review_status IN ('approved', 'rejected', 'uncertain')),
  display_safe        boolean     NOT NULL DEFAULT false,
  child_use_suitable  boolean     NOT NULL DEFAULT false,
  min_age             smallint    CHECK (min_age IS NULL OR (min_age >= 0 AND min_age <= 17)),
  max_age             smallint    CHECK (max_age IS NULL OR (max_age >= 0 AND max_age <= 17)),
  age_bands           text[]      NOT NULL DEFAULT '{}',
  supervision         text        CHECK (supervision IS NULL OR supervision IN ('none', 'recommended', 'required')),
  indoor_outdoor      text[]      NOT NULL DEFAULT '{}',
  activities          text[]      NOT NULL DEFAULT '{}',
  group_suitable      boolean,
  party_suitable      boolean,
  note                text,
  reviewed_by         uuid,
  reviewed_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (min_age IS NULL OR max_age IS NULL OR min_age <= max_age),
  CHECK (age_bands <@ ARRAY['0-3', '4-6', '7-9', '10-12', '13-17']::text[]),
  CHECK (indoor_outdoor <@ ARRAY['indoor', 'outdoor']::text[]),
  -- approved means at least one Kids use was confirmed
  CHECK (review_status <> 'approved' OR display_safe OR child_use_suitable)
);
CREATE INDEX IF NOT EXISTS gift_kids_reviews_status ON gift_kids_reviews (review_status);

DROP TRIGGER IF EXISTS trg_gift_kids_reviews_updated_at ON gift_kids_reviews;
CREATE TRIGGER trg_gift_kids_reviews_updated_at
  BEFORE UPDATE ON gift_kids_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE gift_kids_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gift_kids_reviews_service ON gift_kids_reviews;
CREATE POLICY gift_kids_reviews_service ON gift_kids_reviews FOR ALL
  USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

ALTER TABLE areas ADD COLUMN IF NOT EXISTS kids_mode text NOT NULL DEFAULT 'auto';
ALTER TABLE areas DROP CONSTRAINT IF EXISTS areas_kids_mode_check;
ALTER TABLE areas ADD CONSTRAINT areas_kids_mode_check CHECK (kids_mode IN ('auto', 'on', 'off'));
