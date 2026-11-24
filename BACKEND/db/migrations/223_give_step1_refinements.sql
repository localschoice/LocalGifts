-- 223: Give 1.0 final (ONE MASTER 13 Nov 2026 §02-04). Idempotent; Admin-editable data afterwards.
--   1. Step 1: the five broad moments get four optional refinement chips each (+ Anders in the app). One canonical occasion option per
--      concept; a shared concept (Nieuwe baan, Jubileum) has several explicit parent placements (give3_moment_refinements).
--      Each new occasion links to the matching Admin occasion item (V10 keys, migration 219), so occasion relevance uses existing tags.
--   2. The nine moments in the approved row-major order and labels (Liefde & samen / Steuntje in de rug / Succes & nieuwe start).
--   3. "Sport & activiteiten" becomes "Iets actiefs" / "Get Active" (same key, mapping and image).
--   4. Labels of existing Step 2 options as written in the master (ids and keys unchanged).
BEGIN;

CREATE TABLE IF NOT EXISTS give3_moment_refinements (
  moment_id          uuid        NOT NULL REFERENCES give3_moments(id) ON DELETE CASCADE,
  occasion_option_id uuid        NOT NULL REFERENCES give3_options(id) ON DELETE CASCADE,
  position           int         NOT NULL DEFAULT 0,
  active             boolean     NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (moment_id, occasion_option_id)
);
ALTER TABLE give3_moment_refinements ENABLE ROW LEVEL SECURITY;

-- canonical occasion options (existing keys are kept; only missing ones are added)
INSERT INTO give3_options (kind, key, label_nl, label_en, display_order)
SELECT 'occasion', v.key, v.nl, v.en, v.ord FROM (VALUES
  ('christmas', 'Kerst', 'Christmas', 20), ('sinterklaas', 'Sinterklaas', 'St Nicholas', 21), ('new_year', 'Nieuwjaar', 'New Year', 22),
  ('easter', 'Pasen', 'Easter', 23), ('graduated', 'Geslaagd', 'Passed', 24), ('birth', 'Geboorte', 'New Baby', 25),
  ('new_job', 'Nieuwe baan', 'New Job', 26), ('anniversary', 'Jubileum', 'Anniversary', 27), ('valentines', 'Valentijnsdag', 'Valentine''s Day', 28),
  ('wedding_day', 'Trouwdag', 'Wedding Anniversary', 29), ('thinking_of_you', 'Ik denk aan je', 'Thinking of You', 30),
  ('get_well', 'Beterschap', 'Get Well Soon', 31), ('strength', 'Sterkte', 'Strength', 32), ('pick_me_up', 'Opkikker', 'Pick-Me-Up', 33),
  ('here_for_you', 'Ik ben er voor je', 'I''m Here for You', 34), ('moving', 'Verhuizing', 'New Home', 35),
  ('graduation', 'Afstuderen', 'Graduation', 36), ('retirement', 'Pensioen', 'Retirement', 37)
) AS v(key, nl, en, ord)
ON CONFLICT (kind, key) DO NOTHING;

-- link to the Admin occasion items (V10 keys / reused legacy keys) that Gifts are tagged with
INSERT INTO give3_occasion_links (occasion_option_id, legacy_occasion_id)
SELECT o.id, t.id FROM (VALUES
  ('christmas', 'occasion.kerstmis'), ('sinterklaas', 'occasion.sinterklaas'), ('new_year', 'occasion.nieuwjaar'), ('easter', 'occasion.pasen'),
  ('graduated', 'occasion.geslaagd'), ('birth', 'occasion.geboorte'), ('new_job', 'occasion.nieuwe_baan'),
  ('anniversary', 'occasion.relatiejubileum'), ('anniversary', 'occasion.huwelijksjubileum'), ('anniversary', 'occasion.werkjubileum'),
  ('valentines', 'occasion.valentijnsdag'), ('wedding_day', 'occasion.huwelijksjubileum'), ('thinking_of_you', 'occasion.ik_denk_aan_je'),
  ('get_well', 'get_well'), ('strength', 'occasion.sterkte'), ('pick_me_up', 'occasion.hart_onder_de_riem'), ('here_for_you', 'occasion.troost'),
  ('moving', 'occasion.nieuwe_woning'), ('graduation', 'occasion.diploma_behaald'), ('retirement', 'occasion.pensioen')
) AS m(opt_key, sys_key)
JOIN give3_options o ON o.kind = 'occasion' AND o.key = m.opt_key
JOIN give_taxonomy_items t ON t.system_key = m.sys_key AND t."group" = 'occasion'
ON CONFLICT DO NOTHING;

-- four chips per broad moment, in the approved order
INSERT INTO give3_moment_refinements (moment_id, occasion_option_id, position)
SELECT mo.id, o.id, r.pos FROM (VALUES
  ('holidays', 'christmas', 1), ('holidays', 'sinterklaas', 2), ('holidays', 'new_year', 3), ('holidays', 'easter', 4),
  ('celebrate', 'graduated', 1), ('celebrate', 'birth', 2), ('celebrate', 'new_job', 3), ('celebrate', 'anniversary', 4),
  ('love', 'valentines', 1), ('love', 'wedding_day', 2), ('love', 'anniversary', 3), ('love', 'thinking_of_you', 4),
  ('support', 'get_well', 1), ('support', 'strength', 2), ('support', 'pick_me_up', 3), ('support', 'here_for_you', 4),
  ('new_beginning', 'new_job', 1), ('new_beginning', 'moving', 2), ('new_beginning', 'graduation', 3), ('new_beginning', 'retirement', 4)
) AS r(moment_key, opt_key, pos)
JOIN give3_moments mo ON mo.key = r.moment_key
JOIN give3_options o ON o.kind = 'occasion' AND o.key = r.opt_key
ON CONFLICT (moment_id, occasion_option_id) DO UPDATE SET position = EXCLUDED.position, active = true, updated_at = now();

-- the nine moments: approved labels and 3 x 3 row-major order
UPDATE give3_moments m SET display_order = v.ord, label_nl = COALESCE(v.nl, m.label_nl), label_en = COALESCE(v.en, m.label_en), updated_at = now()
FROM (VALUES
  ('birthday', 1, NULL, NULL), ('thank_you', 2, NULL, NULL), ('just_because', 3, NULL, NULL),
  ('for_myself', 4, NULL, NULL), ('holidays', 5, NULL, NULL), ('celebrate', 6, NULL, NULL),
  ('love', 7, 'Liefde & samen', 'Love & Together'), ('support', 8, 'Steuntje in de rug', 'A Little Support'), ('new_beginning', 9, 'Succes & nieuwe start', 'Success & New Start')
) AS v(key, ord, nl, en)
WHERE m.key = v.key;

-- interest tile rename (key, mapping and image unchanged)
UPDATE give3_preferences SET label_nl = 'Iets actiefs', label_en = 'Get Active', updated_at = now() WHERE key = 'sport';

-- Step 2 option labels as written in the master
UPDATE give3_options o SET label_nl = v.nl, label_en = v.en, updated_at = now()
FROM (VALUES
  ('offer', 'dinner', 'Uit eten / Diner', 'Dining Out / Dinner'), ('offer', 'nails_care', 'Nagels & verzorging', 'Nails & Care'),
  ('offer', 'active_sports', 'Sportieve activiteiten', 'Sporty Activities'), ('offer', 'outdoor_adventure', 'Outdoor & avontuur', 'Outdoor & Adventure'),
  ('diet', 'vegan', 'Veganistisch', 'Vegan'), ('accessibility', 'wheelchair', 'Rolstoelvriendelijk', 'Wheelchair Friendly'),
  ('environment', 'city_centre', 'Centrum', 'City Centre')
) AS v(kind, key, nl, en)
WHERE o.kind = v.kind AND o.key = v.key;

COMMIT;
