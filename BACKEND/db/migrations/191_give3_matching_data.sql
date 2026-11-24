-- ============================================================
-- Migration: 191_give3_matching_data
-- Give 2.0 + GMC R2, Phase 4: the verified Gift data the new matching engine reads (chapters 9, 10, 12-16).
--
--   give3_attribute_refinements  the EXISTING Admin-assigned Gift attributes (gift_attributes, migrations 177/189) mapped to the new
--                                refinement values (Sfeer & Beleving, Interesse, Waar?, Planning, Soort cadeau). The five groups line
--                                up almost one-to-one with the attribute groups already in use, so real Gift data supports the new
--                                refinements instead of inventing tags. Editable by Admin.
--   give3_gift_cuisines          which cuisines a Gift genuinely offers (Admin-managed). Empty until Admin/Business data exists: a
--                                selected cuisine never matches a Gift without it (unknown never passes an active filter).
--   give3_occasion_links         new occasion options -> the legacy occasion taxonomy items already tagged on Gifts
--                                (gift_give_occasions), so existing verified occasion tags give occasion relevance. Occasions with no
--                                legacy equivalent (Kerst, Valentijn, ...) have no link and therefore never score.
--
-- Safe to re-run. Purely additive; nothing existing changes.
-- ============================================================

CREATE TABLE IF NOT EXISTS give3_attribute_refinements (
  attribute_id    uuid        NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE CASCADE,
  refine_value_id uuid        NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (attribute_id, refine_value_id)
);
CREATE INDEX IF NOT EXISTS idx_give3_attr_refinements_value ON give3_attribute_refinements(refine_value_id);
ALTER TABLE give3_attribute_refinements ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS give3_gift_cuisines (
  gift_id    uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  cuisine_id uuid        NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (gift_id, cuisine_id)
);
CREATE INDEX IF NOT EXISTS idx_give3_gift_cuisines_cuisine ON give3_gift_cuisines(cuisine_id);
ALTER TABLE give3_gift_cuisines ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS give3_occasion_links (
  occasion_option_id  uuid        NOT NULL REFERENCES give3_options(id) ON DELETE CASCADE,
  legacy_occasion_id  uuid        NOT NULL REFERENCES give_taxonomy_items(id) ON DELETE CASCADE,
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid,
  PRIMARY KEY (occasion_option_id, legacy_occasion_id)
);
ALTER TABLE give3_occasion_links ENABLE ROW LEVEL SECURITY;

-- ─── Starting mappings (Admin can change them) ──────────────────────────────
INSERT INTO give3_attribute_refinements (attribute_id, refine_value_id)
SELECT a.id, v.id
FROM (VALUES
  ('attr_relaxing', 'relax'), ('attr_cosy', 'cosy'), ('attr_romantic', 'romantic'), ('attr_luxury', 'luxury'),
  ('attr_surprising', 'surprising'), ('attr_active', 'active_fun'), ('attr_adventurous', 'adventure'), ('attr_creative', 'creative'),
  ('attr_tasty_food', 'good_food'), ('attr_coffee_sweet', 'coffee_sweet'), ('attr_drinks_social', 'drinks'), ('attr_beauty_care', 'beauty'),
  ('attr_sporty', 'sport'), ('attr_fashion_style', 'fashion'), ('attr_home_interior', 'home'), ('attr_learn_make', 'making'),
  ('attr_practical', 'practical'),
  ('attr_at_home', 'at_home'), ('attr_on_location', 'on_location'), ('attr_indoor', 'indoors'), ('attr_outdoor', 'outdoors'),
  ('attr_last_minute', 'last_minute'), ('attr_flexible', 'flexible'), ('attr_booking_required', 'booking_ok'),
  ('attr_weekdays', 'weekdays'), ('attr_weekend', 'weekend'),
  ('attr_experience', 'experience'), ('attr_tangible', 'product'), ('attr_treat', 'pampering'),
  ('attr_food_drink_kind', 'food_drink'), ('attr_practical_service', 'service')
) AS m(attr_key, value_key)
JOIN give_taxonomy_items a ON a.system_key = m.attr_key AND a."group" = 'attribute'
JOIN give3_options v ON v.kind = 'refine_value' AND v.key = m.value_key
ON CONFLICT DO NOTHING;

INSERT INTO give3_occasion_links (occasion_option_id, legacy_occasion_id)
SELECT o.id, t.id
FROM (VALUES
  ('birthday', 'birthday'), ('thanks', 'thank_you'), ('just_because', 'just_because'), ('other', 'other_occasion')
) AS m(new_key, legacy_key)
JOIN give3_options o ON o.kind = 'occasion' AND o.key = m.new_key
JOIN give_taxonomy_items t ON t.system_key = m.legacy_key AND t."group" = 'occasion'
ON CONFLICT DO NOTHING;
