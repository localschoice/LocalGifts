-- ============================================================
-- 214: Classification cleanup + the 16 approved cuisines (client decisions, 11 Nov 2026)
--
-- Data only, no schema change. Nothing is deleted: options are switched off, so Gifts or history that reference them keep working.
--   1. The five old Give categories (track 01, give_taxonomy_items group 'category') that no Gift uses are switched off. The four
--      main business categories (Shops, Eat & Drink, Experiences, Services & Care) stay; their give_taxonomy_items mirror rows get the
--      same NL/EN names as main_categories.
--   2. Interest tiles match the Give 1.0 brief: "Iets lekkers" is "Eten & drinken / Food & Drink"; "Creativiteit & cultuur" (not in the
--      brief, 0 Gifts) is switched off.
--   3. Cuisines (give3_options kind 'cuisine') become the exact 16 of the 06 Nov Give brief, in its numbered order. Existing rows keep their id and key
--      (Japanese -> "Japans & sushi", Mediterranean -> "Mediterraans"); Greek, Korean, Vietnamese, Spanish and American are switched off;
--      Middle Eastern, Dutch, Grill & BBQ, Fish & Seafood and International are added under the same parent as the others.
-- Before applying: run the two checks below; both must return 0 rows, otherwise stop and tell Admin.
--   SELECT t.system_key FROM give_taxonomy_items t JOIN gift_give_category c ON c.category_id = t.id
--    WHERE t.system_key IN ('food_drink','things_to_do','relaxation_care','shopping','useful_practical');
--   SELECT p.key FROM give3_preferences p JOIN gift_give_interests i ON i.interest_id = p.id WHERE p.key = 'creative';
-- Safe to re-run.
-- ============================================================
BEGIN;

-- 1. Categories
UPDATE give_taxonomy_items SET active = false, updated_at = now()
 WHERE "group" = 'category' AND system_key IN ('food_drink', 'things_to_do', 'relaxation_care', 'shopping', 'useful_practical') AND active;

UPDATE give_taxonomy_items t SET label_nl = COALESCE(m.name_nl, m.name), label_en = m.name, active = m.is_active, updated_at = now()
  FROM main_categories m
 WHERE t.id = m.id AND t."group" = 'category'
   AND (t.label_nl IS DISTINCT FROM COALESCE(m.name_nl, m.name) OR t.label_en IS DISTINCT FROM m.name OR t.active IS DISTINCT FROM m.is_active);

-- 2. Interest tiles
UPDATE give3_preferences SET label_nl = 'Eten & drinken', label_en = 'Food & Drink', updated_at = now()
 WHERE key = 'food' AND (label_nl <> 'Eten & drinken' OR label_en <> 'Food & Drink');
UPDATE give3_preferences SET active = false, updated_at = now() WHERE key = 'creative' AND active;

-- 3. Cuisines
UPDATE give3_options SET active = false, updated_at = now()
 WHERE kind = 'cuisine' AND key IN ('greek', 'korean', 'vietnamese', 'spanish', 'american') AND active;

INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en, display_order, active)
SELECT 'cuisine', v.key, (SELECT parent_id FROM give3_options WHERE kind = 'cuisine' AND key = 'italian'), v.nl, v.en, v.ord, true
  FROM (VALUES ('middle_eastern', 'Midden-Oosters', 'Middle Eastern', 12),
               ('dutch', 'Nederlands', 'Dutch', 13),
               ('grill_bbq', 'Grill & BBQ', 'Grill & BBQ', 14),
               ('fish_seafood', 'Vis & seafood', 'Fish & Seafood', 15),
               ('international', 'Wereldkeuken', 'International Cuisine', 16)) AS v(key, nl, en, ord)
 WHERE NOT EXISTS (SELECT 1 FROM give3_options o WHERE o.kind = 'cuisine' AND o.key = v.key);

-- names and order of the 06 Nov Give 1.0 brief (section 04, "A-only Keukens", Order column; the 11 kept rows keep their id and key)
UPDATE give3_options o SET label_nl = v.nl, label_en = v.en, display_order = v.ord, active = true, updated_at = now()
  FROM (VALUES ('italian', 'Italiaans', 'Italian', 1),
               ('chinese', 'Chinees', 'Chinese', 2),
               ('indonesian', 'Indonesisch', 'Indonesian', 3),
               ('indian', 'Indiaas', 'Indian', 4),
               ('mediterranean', 'Mediterraans', 'Mediterranean', 5),
               ('mexican', 'Mexicaans', 'Mexican', 6),
               ('dutch', 'Nederlands', 'Dutch', 7),
               ('fish_seafood', 'Vis & seafood', 'Fish & Seafood', 8),
               ('japanese', 'Japans & sushi', 'Japanese & Sushi', 9),
               ('thai', 'Thais', 'Thai', 10),
               ('surinamese', 'Surinaams', 'Surinamese', 11),
               ('turkish', 'Turks', 'Turkish', 12),
               ('french', 'Frans', 'French', 13),
               ('middle_eastern', 'Midden-Oosters', 'Middle Eastern', 14),
               ('grill_bbq', 'Grill & BBQ', 'Grill & BBQ', 15),
               ('international', 'Wereldkeuken', 'International Cuisine', 16)) AS v(key, nl, en, ord)
 WHERE o.kind = 'cuisine' AND o.key = v.key
   AND (o.label_nl, o.label_en, o.display_order, o.active) IS DISTINCT FROM (v.nl, v.en, v.ord, true);

-- the five switched-off cuisines go after the active ones
UPDATE give3_options SET display_order = 100 + display_order, updated_at = now()
 WHERE kind = 'cuisine' AND NOT active AND display_order < 100;

COMMIT;
