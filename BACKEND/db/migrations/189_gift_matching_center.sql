-- ============================================================
-- Migration: 189_gift_matching_center
-- #52 Gift Matching Center ("LG - Gift Matching Center.pdf").
--
--   1. give_attribute_links: admin-editable mappings from the ONE central attribute library (give_taxonomy_items, group 'attribute')
--      to the matching dimensions: Goals, Wishes (goal_wish), Desired Outcomes (wish) and Relationships.
--      target_key is the target's system_key for goal / goal_wish / outcome, and one of partner|friend|family|colleague for
--      relationship ("Other / skipped" is neutral and has no mappings).
--   2. A small "Matching themes" attribute group with the attributes the brief names that did not exist yet. Every other attribute
--      the brief names already exists in the library and is REUSED (no second tagging system). These attributes are not shown to
--      customers (show_in_give = false): they only support matching.
--   3. The initial relationship mappings from the brief (editable starting preferences, not hard-coded rules).
--   4. recipient_relationship on checkout intents and purchased gifts (the answer to "How do you know the recipient?").
--
-- Safe to re-run. Does not touch purchased Gifts or Wrapped.
-- ============================================================

CREATE TABLE IF NOT EXISTS give_attribute_links (
  attribute_id uuid        NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE CASCADE,
  target_type  text        NOT NULL CHECK (target_type IN ('goal', 'goal_wish', 'outcome', 'relationship')),
  target_key   text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  PRIMARY KEY (attribute_id, target_type, target_key),
  CONSTRAINT give_attribute_links_relationship_key CHECK (target_type <> 'relationship' OR target_key IN ('partner', 'friend', 'family', 'colleague'))
);

CREATE INDEX IF NOT EXISTS idx_give_attribute_links_target ON give_attribute_links(target_type, target_key);

CREATE OR REPLACE FUNCTION enforce_give_attribute_link_attribute()
RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM give_taxonomy_items WHERE id = NEW.attribute_id AND "group" = 'attribute') THEN
    RAISE EXCEPTION 'give_attribute_links.attribute_id % does not reference an attribute row', NEW.attribute_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_give_attribute_link_attribute ON give_attribute_links;
CREATE TRIGGER trg_give_attribute_link_attribute
  BEFORE INSERT OR UPDATE ON give_attribute_links
  FOR EACH ROW EXECUTE FUNCTION enforce_give_attribute_link_attribute();

ALTER TABLE give_attribute_links ENABLE ROW LEVEL SECURITY;

-- ─── Matching themes: only what did not exist yet ───────────────────────────
INSERT INTO give_taxonomy_items (system_key, "group", label_nl, label_en, icon_key, display_order, show_in_give)
VALUES ('attrgrp_matching', 'attribute_group', 'Matchthema''s', 'Matching themes', 'sparkles', 8, false)
ON CONFLICT (system_key) DO NOTHING;

INSERT INTO give_taxonomy_items (system_key, "group", attribute_group_id, label_nl, label_en, icon_key, display_order, show_in_give)
SELECT v.system_key, 'attribute', g.id, v.label_nl, v.label_en, v.icon_key, v.display_order, false
FROM (VALUES
  ('attr_personalised',   'Persoonlijk cadeau',      'Personalised gift',    'gift',     1),
  ('attr_fun_playful',    'Leuk & speels',           'Fun & playful',        'sparkles', 2),
  ('attr_appreciation',   'Waardering',              'Appreciation',         'heart',    3),
  ('attr_celebration',    'Viering',                 'Celebration',          'party',    4),
  ('attr_flexible_choice','Flexibele cadeaukeuze',   'Flexible gift choice', 'gift',     5)
) AS v(system_key, label_nl, label_en, icon_key, display_order)
CROSS JOIN give_taxonomy_items g
WHERE g.system_key = 'attrgrp_matching'
ON CONFLICT (system_key) DO NOTHING;

-- ─── Initial relationship mappings (from the brief; editable in Admin) ──────
-- Partner: Romance, Quality Time for Two, Shared Experiences, Special Dining, Relaxation & Wellness, Personalised Gifts
-- Friend:  Fun & Playful, Adventure, Shared Experiences, Surprises, Casual Dining, Hobbies & Interests
-- Family:  Quality Time, Shared Experiences, Relaxation & Wellness, Hobbies & Interests, Practical Gifts, Dining Together
-- Colleague: Appreciation, Celebration, Flexible Gift Choice, Casual Dining, Practical Gifts
INSERT INTO give_attribute_links (attribute_id, target_type, target_key)
SELECT a.id, 'relationship', m.rel
FROM (VALUES
  ('partner',   'attr_romantic'), ('partner', 'attr_for_two'), ('partner', 'attr_experience'), ('partner', 'attr_tasty_food'),
  ('partner',   'attr_luxury'), ('partner', 'attr_cosy'), ('partner', 'attr_relaxing'), ('partner', 'attr_treat'),
  ('partner',   'attr_beauty_care'), ('partner', 'attr_personalised'),
  ('friend',    'attr_fun_playful'), ('friend', 'attr_adventurous'), ('friend', 'attr_active'), ('friend', 'attr_experience'),
  ('friend',    'attr_with_friends'), ('friend', 'attr_surprising'), ('friend', 'attr_drinks_social'), ('friend', 'attr_coffee_sweet'),
  ('friend',    'attr_creative'), ('friend', 'attr_learn_make'), ('friend', 'attr_sporty'),
  ('family',    'attr_for_family'), ('family', 'attr_with_kids'), ('family', 'attr_experience'), ('family', 'attr_relaxing'),
  ('family',    'attr_treat'), ('family', 'attr_beauty_care'), ('family', 'attr_creative'), ('family', 'attr_learn_make'),
  ('family',    'attr_sporty'), ('family', 'attr_practical'), ('family', 'attr_practical_service'), ('family', 'attr_tasty_food'),
  ('family',    'attr_for_group'),
  ('colleague', 'attr_appreciation'), ('colleague', 'attr_celebration'), ('colleague', 'attr_flexible_choice'),
  ('colleague', 'attr_coffee_sweet'), ('colleague', 'attr_drinks_social'), ('colleague', 'attr_practical'),
  ('colleague', 'attr_practical_service')
) AS m(rel, attr_key)
JOIN give_taxonomy_items a ON a.system_key = m.attr_key AND a."group" = 'attribute'
ON CONFLICT DO NOTHING;

-- ─── The Relationship answer travels with the checkout and the purchased Gift ─
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS recipient_relationship text
  CHECK (recipient_relationship IS NULL OR recipient_relationship IN ('partner', 'friend', 'family', 'colleague', 'other'));
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS recipient_relationship text
  CHECK (recipient_relationship IS NULL OR recipient_relationship IN ('partner', 'friend', 'family', 'colleague', 'other'));
