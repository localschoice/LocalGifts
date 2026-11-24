-- ============================================================
-- 218: Give 1.0 Step 2 - "Specifieke voorkeuren" (06 Nov Give brief sections 04/05, counts rule 10 Nov 2026)
--
-- ONE taxonomy: the new options are rows in the existing Admin-managed give3_options (stable ids, NL/EN labels, order, active), next to
-- the cuisines. New kinds:
--   who            Met wie? (6)                          offer_group  Aanbod A-D (4 internal groups, not categories)
--   offer          the 27 canonical offerings, parent = canonical group; extra display placements in give3_offer_placements
--                  (Praktische diensten: one id, shown in B and D - never a duplicate record)
--   diet           Dieetvoorkeuren (5)                   environment  Omgeving (6)
--   accessibility  Toegankelijkheid (4)                  facility     Voorzieningen (5)
--   service        Uitvoering (3)
-- gift_give_options = which of these options Admin confirmed for a Gift (unknown = no row = never passes an active filter).
-- give3_interest_offer_groups = the central, configurable main-interest -> offer-group mapping of the brief.
-- Additive only; nothing existing changes. Safe to re-run.
-- ============================================================
BEGIN;

ALTER TABLE give3_options DROP CONSTRAINT IF EXISTS give3_options_kind_check;
ALTER TABLE give3_options ADD CONSTRAINT give3_options_kind_check CHECK (kind = ANY (ARRAY[
  'relationship', 'occasion', 'participant', 'refine_group', 'refine_value', 'cuisine',
  'who', 'offer_group', 'offer', 'diet', 'environment', 'accessibility', 'facility', 'service']));
ALTER TABLE give3_options DROP CONSTRAINT IF EXISTS give3_options_parent_pairing;
ALTER TABLE give3_options ADD CONSTRAINT give3_options_parent_pairing CHECK (
  (kind = ANY (ARRAY['refine_value', 'cuisine', 'offer']) AND parent_id IS NOT NULL)
  OR (kind <> ALL (ARRAY['refine_value', 'cuisine', 'offer']) AND parent_id IS NULL));

CREATE TABLE IF NOT EXISTS give3_offer_placements (
  offer_id      uuid NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  group_id      uuid NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  display_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (offer_id, group_id)
);
ALTER TABLE give3_offer_placements ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS give3_interest_offer_groups (
  interest_id uuid NOT NULL REFERENCES give3_preferences(id) ON DELETE CASCADE,
  group_id    uuid NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  PRIMARY KEY (interest_id, group_id)
);
ALTER TABLE give3_interest_offer_groups ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS gift_give_options (
  gift_id    uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  option_id  uuid        NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (gift_id, option_id)
);
CREATE INDEX IF NOT EXISTS idx_gift_give_options_option ON gift_give_options(option_id);
ALTER TABLE gift_give_options ENABLE ROW LEVEL SECURITY;

-- Options without a parent
INSERT INTO give3_options (kind, key, label_nl, label_en, display_order)
SELECT v.kind, v.key, v.nl, v.en, v.ord FROM (VALUES
  ('who', 'for_one', 'Voor één', 'For One', 1), ('who', 'for_two', 'Voor twee', 'For Two', 2), ('who', 'with_friends', 'Met vrienden', 'With Friends', 3),
  ('who', 'with_children', 'Met kinderen', 'With Children', 4), ('who', 'for_family', 'Voor het gezin', 'For the Family', 5), ('who', 'for_group', 'Voor een groep', 'For a Group', 6),
  ('offer_group', 'A', 'Eten & drinken', 'Food & Drink', 1), ('offer_group', 'B', 'Ontspanning & verzorging', 'Relaxation & Personal Care', 2),
  ('offer_group', 'C', 'Belevenissen', 'Experiences', 3), ('offer_group', 'D', 'Winkels & producten', 'Shops & Products', 4),
  ('diet', 'halal', 'Halal', 'Halal', 1), ('diet', 'vegetarian', 'Vegetarisch', 'Vegetarian', 2), ('diet', 'vegan', 'Vegan', 'Vegan', 3),
  ('diet', 'gluten_free', 'Glutenvrije opties', 'Gluten-Free Options', 4), ('diet', 'alcohol_free', 'Alcoholvrij', 'Alcohol-Free', 5),
  ('environment', 'beach', 'Aan het strand', 'By the Beach', 1), ('environment', 'water', 'Aan het water', 'By the Water', 2), ('environment', 'nature', 'In de natuur', 'In Nature', 3),
  ('environment', 'city_centre', 'In het centrum', 'In the City Centre', 4), ('environment', 'indoors', 'Binnen', 'Indoors', 5), ('environment', 'outdoors', 'Buiten', 'Outdoors', 6),
  ('accessibility', 'wheelchair', 'Rolstoeltoegankelijk', 'Wheelchair Accessible', 1), ('accessibility', 'accessible_toilet', 'Aangepast toilet', 'Accessible Toilet', 2),
  ('accessibility', 'low_sensory', 'Prikkelarme omgeving', 'Low-Sensory Environment', 3),
  ('accessibility', 'visually_impaired', 'Geschikt voor bezoekers met een visuele beperking', 'Suitable for Visually Impaired Visitors', 4),
  ('facility', 'terrace', 'Terras', 'Terrace', 1), ('facility', 'parking', 'Parkeergelegenheid', 'Parking Available', 2), ('facility', 'child_friendly', 'Kindvriendelijk', 'Child-Friendly', 3),
  ('facility', 'private_room', 'Privéruimte', 'Private Room', 4), ('facility', 'groups', 'Geschikt voor groepen', 'Suitable for Groups', 5),
  ('service', 'pickup', 'Afhalen', 'Pickup', 1), ('service', 'delivery', 'Bezorgen', 'Delivery', 2), ('service', 'at_home', 'Aan huis', 'At Home', 3)
) AS v(kind, key, nl, en, ord)
ON CONFLICT (kind, key) DO NOTHING;

-- The 27 canonical offerings (parent = canonical group)
INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en, display_order)
SELECT 'offer', v.key, g.id, v.nl, v.en, v.ord FROM (VALUES
  ('A', 'dinner', 'Diner', 'Dinner', 1), ('A', 'lunch_brunch', 'Lunch & brunch', 'Lunch & Brunch', 2), ('A', 'breakfast', 'Ontbijt', 'Breakfast', 3),
  ('A', 'high_tea', 'High tea', 'High Tea', 4), ('A', 'coffee_cake', 'Koffie & gebak', 'Coffee & Cake', 5), ('A', 'drinks', 'Borrel & drankjes', 'Drinks & Socialising', 6),
  ('A', 'tastings', 'Proeverijen', 'Tastings', 7), ('A', 'bakery_treats', 'Bakkerij & lekkers', 'Bakery & Treats', 8),
  ('B', 'massage', 'Massage', 'Massage', 1), ('B', 'spa_wellness', 'Spa & wellness', 'Spa & Wellness', 2), ('B', 'hair_styling', 'Kapper & styling', 'Hairdresser & Styling', 3),
  ('B', 'beauty_treatment', 'Schoonheidsbehandeling', 'Beauty Treatment', 4), ('B', 'nails_care', 'Nagels & persoonlijke verzorging', 'Nails & Personal Care', 5),
  ('B', 'practical_services', 'Praktische diensten', 'Practical Services', 6),
  ('C', 'day_out', 'Dagje uit', 'Day Out', 1), ('C', 'workshops', 'Workshops', 'Workshops', 2), ('C', 'creative_activities', 'Creatieve activiteiten', 'Creative Activities', 3),
  ('C', 'culture_entertainment', 'Cultuur & entertainment', 'Culture & Entertainment', 4), ('C', 'active_sports', 'Sport & actieve belevenissen', 'Active & Sports', 5),
  ('C', 'outdoor_adventure', 'Buiten & avontuur', 'Outdoor & Adventure', 6),
  ('D', 'flowers_plants', 'Bloemen & planten', 'Flowers & Plants', 1), ('D', 'fashion_accessories', 'Mode & accessoires', 'Fashion & Accessories', 2),
  ('D', 'jewellery', 'Sieraden', 'Jewellery', 3), ('D', 'home_interiors', 'Wonen & interieur', 'Home & Interiors', 4), ('D', 'delicacies', 'Delicatessen', 'Delicacies', 5),
  ('D', 'books_hobbies', 'Boeken & hobby''s', 'Books & Hobbies', 6), ('D', 'handmade_personalised', 'Handgemaakt & gepersonaliseerd', 'Handmade & Personalised', 7)
) AS v(grp, key, nl, en, ord)
JOIN give3_options g ON g.kind = 'offer_group' AND g.key = v.grp
ON CONFLICT (kind, key) DO NOTHING;

-- Display placements: every offering in its own group, plus Praktische diensten also last in D (28 placements, 27 ids)
INSERT INTO give3_offer_placements (offer_id, group_id, display_order)
SELECT o.id, o.parent_id, o.display_order FROM give3_options o WHERE o.kind = 'offer'
ON CONFLICT DO NOTHING;
INSERT INTO give3_offer_placements (offer_id, group_id, display_order)
SELECT o.id, g.id, 8 FROM give3_options o JOIN give3_options g ON g.kind = 'offer_group' AND g.key = 'D'
 WHERE o.kind = 'offer' AND o.key = 'practical_services'
ON CONFLICT DO NOTHING;

-- Main interest -> offer groups (brief table "Interest -> Offer mapping"); Admin can change these rows later
INSERT INTO give3_interest_offer_groups (interest_id, group_id)
SELECT p.id, g.id FROM (VALUES
  ('food', 'A'), ('relax', 'B'), ('experience', 'C'), ('experience', 'B'), ('physical', 'D'),
  ('together', 'A'), ('together', 'B'), ('together', 'C'), ('sport', 'C'),
  ('value', 'A'), ('value', 'B'), ('value', 'C'), ('value', 'D')
) AS v(interest, grp)
JOIN give3_preferences p ON p.key = v.interest
JOIN give3_options g ON g.kind = 'offer_group' AND g.key = v.grp
ON CONFLICT DO NOTHING;

COMMIT;
NOTIFY pgrst, 'reload schema';
