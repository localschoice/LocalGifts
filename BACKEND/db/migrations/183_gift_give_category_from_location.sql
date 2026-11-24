-- ============================================================
-- Migration: 183_gift_give_category_from_location
-- #52 Give 2.0 - a Gift is only eligible for Give when it has a Give
-- category (`gift_give_category`). That row was only ever written by Admin
-- (Give settings), so every Gift a business created itself was silently
-- excluded from Give (11 of 34 published Gifts when this was found).
--
-- A Gift's Give category is its business's main category: the four
-- main_categories (Shops, Eat & Drink, Experiences, Services & care) are
-- mirrored in give_taxonomy_items with the SAME ids. So:
--   0. give locations that only have a category TEXT their main_category_id;
--   1. backfill every Gift that has none, from its location's main category;
--   2. keep it automatic: a trigger fills it for every new Gift, whatever
--      path created it (business app, onboarding, Admin).
-- It never overwrites a category Admin has set (ON CONFLICT DO NOTHING).
-- Gifts of a location with no main category stay without one (Admin or the
-- business must set the location's category first).
-- Safe to re-run.
-- ============================================================

-- 0. A self-registered business stored its category as text only ("Eat & Drink") and never got a main_category_id, so its
--    Gifts could not be categorised. Resolve it from that text where it matches a main category by name.
UPDATE locations l
SET main_category_id = m.id
FROM main_categories m
WHERE l.main_category_id IS NULL
  AND lower(trim(l.category)) = lower(m.name);

INSERT INTO gift_give_category (gift_id, category_id)
SELECT g.id, l.main_category_id
FROM gifts g
JOIN locations l ON l.id = g.location_id
WHERE l.main_category_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM give_taxonomy_items t WHERE t.id = l.main_category_id AND t."group" = 'category')
  AND NOT EXISTS (SELECT 1 FROM gift_give_category c WHERE c.gift_id = g.id)
ON CONFLICT (gift_id) DO NOTHING;

CREATE OR REPLACE FUNCTION set_gift_give_category_from_location()
RETURNS trigger AS $$
BEGIN
  INSERT INTO gift_give_category (gift_id, category_id)
  SELECT NEW.id, l.main_category_id
  FROM locations l
  WHERE l.id = NEW.location_id
    AND l.main_category_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM give_taxonomy_items t WHERE t.id = l.main_category_id AND t."group" = 'category')
  ON CONFLICT (gift_id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_give_category_from_location ON gifts;
CREATE TRIGGER trg_gift_give_category_from_location
  AFTER INSERT ON gifts
  FOR EACH ROW EXECUTE FUNCTION set_gift_give_category_from_location();
