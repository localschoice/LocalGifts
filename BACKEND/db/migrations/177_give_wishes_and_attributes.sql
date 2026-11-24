-- ============================================================
-- Migration: 177_give_wishes_and_attributes
-- Review #12 (Give Wishes management) + #20 (Gift Attributes 2.0 - one
-- central taxonomy).
--
-- Both live in `give_taxonomy_items`, the same Admin-managed table
-- categories/preferences/occasions already use (stable UUIDs, NL/EN labels,
-- icon, active, display order, audit), instead of a second tag system:
--
--   * wishes            new group 'wish'. The 10 fixed wishes that used to
--                       live in constants/give.js are seeded as rows (their
--                       old keys are kept as `system_key`, so every existing
--                       gift_give_wishes row keeps pointing at the same
--                       wish). `gift_give_wishes.wish_key` loses its
--                       hard-coded CHECK list and becomes a real foreign key
--                       to give_taxonomy_items(system_key).
--   * attribute groups  new group 'attribute_group' (Met wie?, Sfeer, ...).
--   * attributes        new group 'attribute', each belonging to one
--                       attribute group (`attribute_group_id`) and carrying
--                       `show_in_give`.
--   * gift_attributes   Gift -> attribute join (no cap), same shape as the
--                       other gift_give_* joins.
--
-- Safe to re-run: every statement is idempotent.
-- ============================================================

-- ─── 1. widen the taxonomy table ────────────────────────────────────────────

ALTER TABLE give_taxonomy_items DROP CONSTRAINT IF EXISTS give_taxonomy_items_group_check;
ALTER TABLE give_taxonomy_items ADD CONSTRAINT give_taxonomy_items_group_check
  CHECK ("group" IN ('category', 'preference', 'occasion', 'wish', 'attribute_group', 'attribute'));

ALTER TABLE give_taxonomy_items ADD COLUMN IF NOT EXISTS attribute_group_id uuid REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT;
ALTER TABLE give_taxonomy_items ADD COLUMN IF NOT EXISTS show_in_give boolean NOT NULL DEFAULT true;

ALTER TABLE give_taxonomy_items DROP CONSTRAINT IF EXISTS give_taxonomy_attribute_group_pairing;
ALTER TABLE give_taxonomy_items ADD CONSTRAINT give_taxonomy_attribute_group_pairing CHECK (
  ("group" = 'attribute' AND attribute_group_id IS NOT NULL) OR
  ("group" <> 'attribute' AND attribute_group_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_give_taxonomy_attribute_group ON give_taxonomy_items(attribute_group_id);

-- An attribute may only be filed under a row of group 'attribute_group'.
CREATE OR REPLACE FUNCTION enforce_give_taxonomy_attribute_group_is_group()
RETURNS trigger AS $$
BEGIN
  IF NEW.attribute_group_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE id = NEW.attribute_group_id AND "group" = 'attribute_group') THEN
      RAISE EXCEPTION 'attribute_group_id % does not reference an attribute_group row', NEW.attribute_group_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_give_taxonomy_attribute_group_is_group ON give_taxonomy_items;
CREATE TRIGGER trg_give_taxonomy_attribute_group_is_group
  BEFORE INSERT OR UPDATE ON give_taxonomy_items
  FOR EACH ROW EXECUTE FUNCTION enforce_give_taxonomy_attribute_group_is_group();

-- ─── 2. wishes: seed the 10 existing wishes, make wish_key a real FK ────────

INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order) VALUES
  ('switch_off',            'wish', 'Even nergens aan hoeven denken',   'A chance to switch off',                 'moon',      1),
  ('quality_time',          'wish', 'Eindelijk weer iets samen doen',   'Quality time together',                  'wine',      2),
  ('evening_taken_care_of', 'wish', 'Een avond alles uit handen',       'An evening taken care of',               'utensils',  3),
  ('treat_themselves',      'wish', 'Iets wat ze zichzelf nooit gunnen', 'A treat they wouldn''t buy themselves',   'gift',      4),
  ('something_different',   'wish', 'Een keer iets totaal anders',      'Something completely different',         'compass',   5),
  ('moment_to_self',        'wish', 'Een klein moment voor zichzelf',   'A little moment to themselves',          'coffee',    6),
  ('fresh_look',            'wish', 'Een frisse look, een goed gevoel', 'A fresh look and a confidence boost',    'scissors',  7),
  ('job_sorted',            'wish', 'Eindelijk dat klusje geregeld',    'That one job finally sorted',            'wrench',    8),
  ('hobby',                 'wish', 'Meer doen met hun hobby',          'Enjoying their hobby even more',         'palette',   9),
  ('home_nicer',            'wish', 'Thuis nóg fijner maken',           'Make home feel even nicer',              'home',     10)
ON CONFLICT (system_key) DO NOTHING;

ALTER TABLE gift_give_wishes DROP CONSTRAINT IF EXISTS gift_give_wishes_wish_key_check;
ALTER TABLE gift_give_wishes DROP CONSTRAINT IF EXISTS gift_give_wishes_wish_key_fkey;
ALTER TABLE gift_give_wishes ADD CONSTRAINT gift_give_wishes_wish_key_fkey
  FOREIGN KEY (wish_key) REFERENCES give_taxonomy_items(system_key) ON UPDATE RESTRICT ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION enforce_gift_give_wish_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE system_key = NEW.wish_key AND "group" = 'wish') THEN
    RAISE EXCEPTION 'wish_key % does not reference a wish-group row', NEW.wish_key;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_give_wish_group ON gift_give_wishes;
CREATE TRIGGER trg_gift_give_wish_group
  BEFORE INSERT OR UPDATE ON gift_give_wishes
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_give_wish_group();

-- ─── 3. gift_attributes join ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS gift_attributes (
  gift_id      uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  attribute_id uuid        NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE RESTRICT,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gift_id, attribute_id)
);

CREATE INDEX IF NOT EXISTS idx_gift_attributes_attribute ON gift_attributes(attribute_id);

CREATE OR REPLACE FUNCTION enforce_gift_attribute_group()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE id = NEW.attribute_id AND "group" = 'attribute') THEN
    RAISE EXCEPTION 'attribute_id % does not reference an attribute row', NEW.attribute_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_gift_attribute_group ON gift_attributes;
CREATE TRIGGER trg_gift_attribute_group
  BEFORE INSERT OR UPDATE ON gift_attributes
  FOR EACH ROW EXECUTE FUNCTION enforce_gift_attribute_group();

ALTER TABLE gift_attributes ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: every read/write goes through the service
-- role, same posture as the other gift_give_* joins (137_give_taxonomy.sql).

-- ─── 4. seed the attribute groups and attributes (client list, #20) ─────────

INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order) VALUES
  ('attrgrp_with_whom',  'attribute_group', 'Met wie?',      'Who with?',      'users',    1),
  ('attrgrp_vibe',       'attribute_group', 'Sfeer',         'Atmosphere',     'sparkles', 2),
  ('attrgrp_experience', 'attribute_group', 'Beleving',      'Experience',     'compass',  3),
  ('attrgrp_interest',   'attribute_group', 'Interesse',     'Interest',       'heart',    4),
  ('attrgrp_where',      'attribute_group', 'Waar?',         'Where?',         'map-pin',  5),
  ('attrgrp_planning',   'attribute_group', 'Planning',      'Planning',       'calendar', 6),
  ('attrgrp_gift_kind',  'attribute_group', 'Soort cadeau',  'Type of gift',   'gift',     7)
ON CONFLICT (system_key) DO NOTHING;

INSERT INTO give_taxonomy_items (system_key, "group", attribute_group_id, label_nl, label_en, icon_key, display_order)
SELECT v.system_key, 'attribute', g.id, v.label_nl, v.label_en, v.icon_key, v.display_order
FROM (VALUES
  ('attr_for_one',          'attrgrp_with_whom',  'Voor één',                 'For one',                 'user',          1),
  ('attr_for_two',          'attrgrp_with_whom',  'Voor twee',                'For two',                 'users',         2),
  ('attr_with_friends',     'attrgrp_with_whom',  'Met vrienden',             'With friends',            'users',         3),
  ('attr_with_kids',        'attrgrp_with_whom',  'Met kinderen',             'With children',           'baby',          4),
  ('attr_for_family',       'attrgrp_with_whom',  'Voor het gezin',           'For the family',          'home',          5),
  ('attr_for_group',        'attrgrp_with_whom',  'Voor een groep',           'For a group',             'users',         6),

  ('attr_romantic',         'attrgrp_vibe',       'Romantisch',               'Romantic',                'heart',         1),
  ('attr_cosy',             'attrgrp_vibe',       'Gezellig',                 'Cosy',                    'coffee',        2),
  ('attr_luxury',           'attrgrp_vibe',       'Luxe',                     'Luxury',                  'gem',           3),
  ('attr_surprising',       'attrgrp_vibe',       'Verrassend',               'Surprising',              'sparkles',      4),

  ('attr_relaxing',         'attrgrp_experience', 'Ontspannend',              'Relaxing',                'flower-2',      1),
  ('attr_active',           'attrgrp_experience', 'Actief',                   'Active',                  'activity',      2),
  ('attr_adventurous',      'attrgrp_experience', 'Avontuurlijk',             'Adventurous',             'compass',       3),
  ('attr_creative',         'attrgrp_experience', 'Creatief',                 'Creative',                'palette',       4),

  ('attr_tasty_food',       'attrgrp_interest',   'Lekker eten',              'Good food',               'utensils',      1),
  ('attr_coffee_sweet',     'attrgrp_interest',   'Koffie & zoet',            'Coffee & sweets',         'coffee',        2),
  ('attr_drinks_social',    'attrgrp_interest',   'Drinken & borrelen',       'Drinks & socialising',    'wine',          3),
  ('attr_beauty_care',      'attrgrp_interest',   'Beauty & verzorging',      'Beauty & care',           'scissors',      4),
  ('attr_sporty',           'attrgrp_interest',   'Sportief',                 'Sporty',                  'dumbbell',      5),
  ('attr_fashion_style',    'attrgrp_interest',   'Mode & stijl',             'Fashion & style',         'shopping-bag',  6),
  ('attr_home_interior',    'attrgrp_interest',   'Wonen & interieur',        'Home & interior',         'home',          7),
  ('attr_learn_make',       'attrgrp_interest',   'Leren & maken',            'Learning & making',       'book-open',     8),
  ('attr_practical',        'attrgrp_interest',   'Praktisch',                'Practical',               'wrench',        9),

  ('attr_at_home',          'attrgrp_where',      'Voor thuis',               'At home',                 'home',          1),
  ('attr_on_location',      'attrgrp_where',      'Op locatie',               'On location',             'map-pin',       2),
  ('attr_indoor',           'attrgrp_where',      'Binnen',                   'Indoors',                 'door-open',     3),
  ('attr_outdoor',          'attrgrp_where',      'Buiten',                   'Outdoors',                'trees',         4),

  ('attr_last_minute',      'attrgrp_planning',   'Last minute',              'Last minute',             'clock',         1),
  ('attr_flexible',         'attrgrp_planning',   'Flexibel in te plannen',   'Flexible to schedule',    'calendar',      2),
  ('attr_booking_required', 'attrgrp_planning',   'Reserveren nodig',         'Booking required',        'calendar-check',3),
  ('attr_weekdays',         'attrgrp_planning',   'Doordeweeks',              'Weekdays',                'calendar',      4),
  ('attr_weekend',          'attrgrp_planning',   'Weekend',                  'Weekend',                 'calendar',      5),

  ('attr_experience',       'attrgrp_gift_kind',  'Belevenis',                'Experience',              'ticket',        1),
  ('attr_tangible',         'attrgrp_gift_kind',  'Iets tastbaars',           'Something tangible',      'package',       2),
  ('attr_treat',            'attrgrp_gift_kind',  'Verwenmoment',             'A pampering moment',      'sparkles',      3),
  ('attr_food_drink_kind',  'attrgrp_gift_kind',  'Eten & drinken',           'Food & drink',            'utensils',      4),
  ('attr_practical_service','attrgrp_gift_kind',  'Praktische service',       'Practical service',       'wrench',        5)
) AS v(system_key, group_key, label_nl, label_en, icon_key, display_order)
JOIN give_taxonomy_items g ON g.system_key = v.group_key AND g."group" = 'attribute_group'
ON CONFLICT (system_key) DO NOTHING;
