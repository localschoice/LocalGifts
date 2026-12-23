-- 272: Home seasonal carousel follows moving holidays + a year schedule (client follow-up on #05 / #37, 23 Dec 2026).
--
-- A seasonal row now has EITHER a fixed yearly window (starts_md / ends_md, as before) OR a holiday from the Gift Calendar library
-- (holiday_key = gift_calendar_holidays.library_key). A holiday row is shown from `lead_days` before the holiday's date in that year
-- until `trail_days` after its last day, so Easter, Mother's Day, Father's Day and Eid move with the calendar on their own, every year.
-- The date rules are the Gift Calendar's own (lib/holidayRules.js); nothing is stored per year.
--
-- Also seeds the year schedule (one seasonal row per main gifting moment). Seeded rows are active but have no Gifts yet: a row without
-- an eligible LIVE Gift is never shown on Home, so nothing changes for visitors until Admin links Gifts. Safe to re-run.

ALTER TABLE home_carousels
  ADD COLUMN IF NOT EXISTS holiday_key text,
  ADD COLUMN IF NOT EXISTS lead_days   smallint NOT NULL DEFAULT 21,
  ADD COLUMN IF NOT EXISTS trail_days  smallint NOT NULL DEFAULT 0;

ALTER TABLE home_carousels DROP CONSTRAINT IF EXISTS home_carousels_lead_trail_range;
ALTER TABLE home_carousels ADD CONSTRAINT home_carousels_lead_trail_range CHECK (lead_days BETWEEN 0 AND 120 AND trail_days BETWEEN 0 AND 30);

-- A seasonal row has exactly one way of saying when it runs; the evergreen row has none.
ALTER TABLE home_carousels DROP CONSTRAINT IF EXISTS home_carousels_window_by_kind;
ALTER TABLE home_carousels ADD CONSTRAINT home_carousels_window_by_kind CHECK (
  (kind = 'seasonal' AND holiday_key IS NULL AND starts_md IS NOT NULL AND ends_md IS NOT NULL)
  OR (kind = 'seasonal' AND holiday_key IS NOT NULL AND starts_md IS NULL AND ends_md IS NULL)
  OR (kind = 'evergreen' AND holiday_key IS NULL AND starts_md IS NULL AND ends_md IS NULL)
);

-- Year schedule. Lower display_order wins when two windows overlap (Sinterklaas before Christmas until 5 December), and a row
-- without Gifts gives way to the next one. Christmas keeps its existing fixed window (15 Nov - 26 Dec).
INSERT INTO home_carousels (kind, key, holiday_key, lead_days, trail_days, title_nl, title_en, subtitle_nl, subtitle_en, see_all_href, active, display_order)
SELECT 'seasonal', v.key, v.holiday_key, v.lead_days, v.trail_days, v.title_nl, v.title_en,
       'Bijzondere cadeaus voor dit moment, gewoon uit de buurt.', 'Special gifts for this moment, right from your neighbourhood.',
       '/discover', true, v.display_order
FROM (VALUES
  ('valentijn',     'valentines_day',   21, 0, 'Verras iemand met Valentijnsdag', 'Surprise someone on Valentine''s Day', 20),
  ('suikerfeest',   'eid_al_fitr',      14, 2, 'Verras iemand met Suikerfeest',   'Surprise someone for Eid al-Fitr',    30),
  ('pasen',         'easter',           14, 0, 'Verras iemand met Pasen',         'Surprise someone this Easter',        40),
  ('moederdag',     'mothers_day',      21, 0, 'Verras mama op Moederdag',        'Surprise Mum on Mother''s Day',       50),
  ('grootouderdag', 'grandparents_day', 14, 0, 'Verras opa en oma',               'Surprise your grandparents',          60),
  ('vaderdag',      'fathers_day',      21, 0, 'Verras papa op Vaderdag',         'Surprise Dad on Father''s Day',       70),
  ('sinterklaas',   'sinterklaas',      21, 0, 'Verras iemand met Sinterklaas',   'Surprise someone for Sinterklaas',     5)
) AS v(key, holiday_key, lead_days, trail_days, title_nl, title_en, display_order)
WHERE EXISTS (SELECT 1 FROM gift_calendar_holidays h WHERE h.library_key = v.holiday_key)
ON CONFLICT (key) DO NOTHING;

-- Check: SELECT key, holiday_key, starts_md, ends_md, lead_days, trail_days, active, display_order FROM home_carousels ORDER BY kind, display_order;
