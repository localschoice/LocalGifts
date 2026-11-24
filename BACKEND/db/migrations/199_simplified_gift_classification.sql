-- ============================================================
-- Migration: 199_simplified_gift_classification
-- Client brief "Simplified gift mapping" (27 Oct 2026). ONE Gift classification, handled only by Admin:
--   4 categories (at least one per Gift, several allowed), 9 moments (optional, several), 9 interests (optional, several),
--   each interest belongs to one category. Businesses provide no matching input.
--
--   gift_give_category   was one row per Gift (PK gift_id); now one row per (Gift, category) so a Gift can have several categories.
--   gift_give_moments    NEW  Gift <-> Moment (give3_moments)
--   gift_give_interests  NEW  Gift <-> Interest (give3_preferences)
--   give3_preferences.category_id  NEW  the one category an interest belongs to (NULL only for the "Everything" default)
--
-- Nothing is deleted: the old wish / goal / attribute links stay in place (read-only history) until the engine no longer reads them.
-- The old trigger that copied the BUSINESS's category onto every new Gift is removed - classification is Admin's job, and a Gift
-- cannot be approved without an active category. Existing Gifts without a category get one from the category the business had chosen
-- (gifts.category), so no live Gift drops out. Safe to re-run.
-- ============================================================

-- 1. several categories per Gift
ALTER TABLE gift_give_category DROP CONSTRAINT IF EXISTS gift_give_category_pkey;
ALTER TABLE gift_give_category ADD PRIMARY KEY (gift_id, category_id);

-- 2. Admin assigns moments and interests directly on the Gift
CREATE TABLE IF NOT EXISTS gift_give_moments (
  gift_id    uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  moment_id  uuid        NOT NULL REFERENCES give3_moments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (gift_id, moment_id)
);
CREATE INDEX IF NOT EXISTS idx_gift_give_moments_moment ON gift_give_moments(moment_id);
ALTER TABLE gift_give_moments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS gift_give_interests (
  gift_id     uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  interest_id uuid        NOT NULL REFERENCES give3_preferences(id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (gift_id, interest_id)
);
CREATE INDEX IF NOT EXISTS idx_gift_give_interests_interest ON gift_give_interests(interest_id);
ALTER TABLE gift_give_interests ENABLE ROW LEVEL SECURITY;

-- 3. each interest belongs to one category (Admin can change it)
ALTER TABLE give3_preferences ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES main_categories(id) ON DELETE RESTRICT;

UPDATE give3_preferences p SET category_id = m.id
FROM main_categories m
WHERE p.category_id IS NULL
  AND m.slug = CASE p.key
    WHEN 'food'       THEN 'eat-drink'
    WHEN 'relax'      THEN 'services-care'
    WHEN 'experience' THEN 'experiences'
    WHEN 'physical'   THEN 'shops'
    WHEN 'together'   THEN 'experiences'
    WHEN 'sport'      THEN 'experiences'
    WHEN 'creative'   THEN 'experiences'
    WHEN 'value'      THEN 'shops'
  END;

-- 4. the business-copy trigger goes (Admin classifies); existing Gifts keep working
DROP TRIGGER IF EXISTS trg_gift_give_category_from_location ON gifts;
DROP FUNCTION IF EXISTS set_gift_give_category_from_location();

INSERT INTO gift_give_category (gift_id, category_id)
SELECT g.id, m.id
FROM gifts g
JOIN main_categories m ON m.slug = CASE g.category
    WHEN 'eat_drink'     THEN 'eat-drink'
    WHEN 'groceries'     THEN 'shops'
    WHEN 'shops'         THEN 'shops'
    WHEN 'experiences'   THEN 'experiences'
    WHEN 'services_care' THEN 'services-care'
    WHEN 'services'      THEN 'services-care'
  END
WHERE NOT EXISTS (SELECT 1 FROM gift_give_category c WHERE c.gift_id = g.id)
  AND EXISTS (SELECT 1 FROM give_taxonomy_items t WHERE t.id = m.id AND t."group" = 'category')
ON CONFLICT DO NOTHING;

-- 5. one atomic write for a Gift's whole classification (replaces the old single-category function)
CREATE OR REPLACE FUNCTION admin_set_gift_classification(p_gift_id uuid, p_category_ids uuid[], p_moment_ids uuid[], p_interest_ids uuid[], p_actor uuid DEFAULT NULL)
RETURNS void AS $$
BEGIN
  DELETE FROM gift_give_category  WHERE gift_id = p_gift_id;
  DELETE FROM gift_give_moments   WHERE gift_id = p_gift_id;
  DELETE FROM gift_give_interests WHERE gift_id = p_gift_id;

  INSERT INTO gift_give_category (gift_id, category_id)
  SELECT p_gift_id, x FROM unnest(COALESCE(p_category_ids, ARRAY[]::uuid[])) AS x;
  INSERT INTO gift_give_moments (gift_id, moment_id, created_by)
  SELECT p_gift_id, x, p_actor FROM unnest(COALESCE(p_moment_ids, ARRAY[]::uuid[])) AS x;
  INSERT INTO gift_give_interests (gift_id, interest_id, created_by)
  SELECT p_gift_id, x, p_actor FROM unnest(COALESCE(p_interest_ids, ARRAY[]::uuid[])) AS x;
END;
$$ LANGUAGE plpgsql;
