-- 284: Theme Calendar V3 (client banner pack of 29 Dec 2026 + implementation clarifications of 25 Dec 2026). Data only, safe to re-run.
--
-- 1. Holiday dates for the next three years. Rule-based holidays (fixed date, Easter offset, nth weekday) already repeat every year on
--    their own; the holidays on a lunar / announced calendar only have the years entered in `explicit_dates`. This adds 2028-2030 for
--    them. Only a year that is missing is added: a date Admin already entered is never overwritten. Islamic dates follow the
--    Umm al-Qura estimate (may move one day with the moon sighting), the same convention as the 2026-2027 entries.
--    Burendag is not extended: its Saturday is announced each year and does not follow one rule.
--
-- 2. Home seasonal rows for the calendar moments the banner pack covers that had no row yet. Each follows its Gift Calendar holiday
--    (migration 272's scheduler; no new occasion ids, no new scheduler). Like migration 272, a row without an eligible LIVE Gift is
--    never shown on Home, so nothing changes for visitors until Admin links Gifts. Titles are the pack's Home titles (NL / EN).
--    Priority: the existing rows keep theirs; a new row that overlaps one of them (Chanoeka with Sinterklaas / Christmas, Lunar New
--    Year with Valentine) ranks after it, so it only shows when the existing row has no Gifts.
--
-- The banner images themselves are site assets (local-gifts/public/themes/<theme>/), chosen in code from the row / occasion key.

UPDATE gift_calendar_holidays h
   SET explicit_dates = v.dates || COALESCE(h.explicit_dates, '{}'::jsonb)
  FROM (VALUES
    ('chinese_new_year', '{"2028":"2028-01-26","2029":"2029-02-13","2030":"2030-02-03"}'::jsonb),
    ('eid_al_fitr',      '{"2028":"2028-02-26","2029":"2029-02-15","2030":"2030-02-05"}'::jsonb),
    ('passover',         '{"2028":"2028-04-10","2029":"2029-03-30","2030":"2030-04-17"}'::jsonb),
    ('eid_al_adha',      '{"2028":"2028-05-05","2029":"2029-04-24","2030":"2030-04-13"}'::jsonb),
    ('diwali',           '{"2028":"2028-10-17","2029":"2029-11-05","2030":"2030-10-26"}'::jsonb),
    ('hanukkah',         '{"2028":"2028-12-12","2029":"2029-12-01","2030":"2030-12-20"}'::jsonb)
  ) AS v(library_key, dates)
 WHERE h.library_key = v.library_key
   AND h.rule_type = 'explicit_dates';

INSERT INTO home_carousels (kind, key, holiday_key, lead_days, trail_days, title_nl, title_en, subtitle_nl, subtitle_en, see_all_href, active, display_order)
SELECT 'seasonal', v.key, v.holiday_key, v.lead_days, v.trail_days, v.title_nl, v.title_en,
       'Bijzondere cadeaus voor dit moment, gewoon uit de buurt.', 'Special gifts for this moment, right from your neighbourhood.',
       '/discover', true, v.display_order
FROM (VALUES
  ('nieuwjaar',      'new_year',         5,  7, 'Nieuwe herinneringen',            'Make new memories',             12),
  ('chanoeka',       'hanukkah',        14,  7, 'Licht om te delen',               'Light to share',                15),
  ('lunar-new-year', 'chinese_new_year', 14,  3, 'Een nieuw begin',                 'A new beginning',               25),
  ('vrouwendag',     'womens_day',       14,  0, 'Vier haar',                       'Celebrate her',                 28),
  ('koningsdag',     'kings_day',        14,  0, 'Geef je stad cadeau',             'Give your city as a gift',      45),
  ('offerfeest',     'eid_al_adha',      14,  2, 'Geef met aandacht',               'Give with care',                65),
  ('vriendschap',    'friendship_day',   14,  0, 'Samen is alles leuker',           'Better together',               75),
  ('dierendag',      'animal_day',       14,  0, 'Ook aan je beste maatje',         'For your best furry friend',    80),
  ('diwali',         'diwali',           14,  1, 'Geef licht en liefde',            'Give light and love',           85)
) AS v(key, holiday_key, lead_days, trail_days, title_nl, title_en, display_order)
WHERE EXISTS (SELECT 1 FROM gift_calendar_holidays h WHERE h.library_key = v.holiday_key)
ON CONFLICT (key) DO NOTHING;

-- Check:
--   SELECT library_key, explicit_dates FROM gift_calendar_holidays WHERE rule_type = 'explicit_dates' ORDER BY library_key;
--   SELECT key, holiday_key, lead_days, trail_days, display_order FROM home_carousels ORDER BY display_order;
