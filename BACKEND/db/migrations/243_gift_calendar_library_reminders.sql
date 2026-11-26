-- ============================================================
-- Migration: 243_gift_calendar_library_reminders
-- Gift Calendar lightweight v1 (client brief "Gift Calendar Master FINAL Refined", 26 Nov 2026, pages 4, 6, 7 and the date register).
--
-- 1. Occasion library: the brief's 36 annual occasions (21 automatically visible, 15 optional) in gift_calendar_holidays.
--      duration_days   a multi-day occasion is ONE occurrence over inclusive local dates (Pasen 2, Pinksteren 2, Kerst 2, Chanoeka 9, Pesach 9)
--      weekend_shift   Koningsdag: 27 Apr, 26 Apr when the 27th is a Sunday; Dag van de Schoonmaker: 15 Jun, Saturday -> Friday, Sunday -> Monday
--      in_catalogue    false = not in the brief's catalogue: hidden for everyone except a customer who explicitly follows it
--      library_key     stable identity of a catalogue entry (makes this migration safe to re-run)
--      merged_into     a retired second day (Tweede Paasdag / Tweede Pinksterdag / Tweede Kerstdag) points at the occasion it is now part of
--    Lunar / announced dates (Chinees Nieuwjaar, Suikerfeest, Offerfeest, Diwali, Chanoeka, Pesach, Burendag) use explicit_dates from the brief's
--    date register (2026 + 2027 only; a year without a date shows nothing rather than a guess - Admin adds later years).
-- 2. Reminder offsets: reminder_offsets int[] on customer_personal_dates and customer_holiday_preferences (days before: 30, 14, 7, 1, 0; 3 is the
--    old "3 dagen" timing, kept valid). NULL = not chosen (the old single reminder_timing / customer default still applies); {} = no reminder.
--
-- Existing data is kept:
--  * Existing rows are matched by name (NL or EN) and updated in place, so their ids - and every customer preference and every checkout intent /
--    Gift tagged to them - stay valid. Eerste Paasdag becomes Pasen, Eerste Pinksterdag Pinksteren, Eerste Kerstdag Kerst (two days each).
--  * The second days are NOT deleted: active = false, merged_into = the merged occasion. A customer who had explicitly switched a second day ON gets
--    the merged occasion switched on (an explicit OFF is not copied: it would hide e.g. Kerst, which is on by default). Checkout intents / Gifts
--    tagged to a second day are re-tagged to the merged occasion (same year), so their status keeps showing on that occurrence. Only the
--    calendar tag columns change; no Gift, payment or voucher field is touched.
--  * Holidays outside the catalogue (Prinsjesdag, Kerstavond, Halloween, Black Friday, Thanksgiving (VS), Onafhankelijkheidsdag (VS), and any
--    other row) stay active with is_default = false and in_catalogue = false: invisible to new customers, still visible to a customer who switched
--    it on (their preference row is untouched).
-- Safe to re-run.
-- ============================================================

ALTER TABLE gift_calendar_holidays
  ADD COLUMN IF NOT EXISTS duration_days smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS weekend_shift text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS in_catalogue  boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS library_key   text,
  ADD COLUMN IF NOT EXISTS merged_into   uuid REFERENCES gift_calendar_holidays(id) ON DELETE SET NULL;

ALTER TABLE customer_personal_dates      ADD COLUMN IF NOT EXISTS reminder_offsets int[];
ALTER TABLE customer_holiday_preferences ADD COLUMN IF NOT EXISTS reminder_offsets int[];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_calendar_holidays_duration_days_check') THEN
    ALTER TABLE gift_calendar_holidays ADD CONSTRAINT gift_calendar_holidays_duration_days_check CHECK (duration_days BETWEEN 1 AND 14);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_calendar_holidays_weekend_shift_check') THEN
    ALTER TABLE gift_calendar_holidays ADD CONSTRAINT gift_calendar_holidays_weekend_shift_check CHECK (weekend_shift IN ('none', 'sunday_to_saturday', 'nearest_weekday'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_personal_dates_reminder_offsets_check') THEN
    ALTER TABLE customer_personal_dates ADD CONSTRAINT customer_personal_dates_reminder_offsets_check
      CHECK (reminder_offsets IS NULL OR reminder_offsets <@ ARRAY[30, 14, 7, 3, 1, 0]);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_holiday_preferences_reminder_offsets_check') THEN
    ALTER TABLE customer_holiday_preferences ADD CONSTRAINT customer_holiday_preferences_reminder_offsets_check
      CHECK (reminder_offsets IS NULL OR reminder_offsets <@ ARRAY[30, 14, 7, 3, 1, 0]);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_calendar_holidays_library_key ON gift_calendar_holidays (library_key) WHERE library_key IS NOT NULL;

-- ─── The library (catalogue + the rows it replaces or hides) ─────────────────
DROP TABLE IF EXISTS tmp_gc_library;
CREATE TEMP TABLE tmp_gc_library (
  library_key text PRIMARY KEY, match_nl text, match_en text,
  name_nl text, name_en text, country_code text, rule_type text,
  rule_month smallint, rule_day smallint, rule_nth smallint, rule_weekday smallint, rule_easter_offset smallint, explicit_dates jsonb,
  duration_days smallint, weekend_shift text, is_default boolean, in_catalogue boolean, sort_order int, merge_into text
);

INSERT INTO tmp_gc_library VALUES
  -- 21 automatically visible (is_default = true)
  ('new_year',         'Nieuwjaarsdag',     'New Year''s Day',  'Nieuwjaarsdag', 'New Year''s Day', 'NL', 'fixed_date', 1, 1, NULL, NULL, NULL, NULL, 1, 'none', true, true, 10, NULL),
  ('valentines_day',   'Valentijnsdag',     'Valentine''s Day', 'Valentijnsdag', 'Valentine''s Day', 'GLOBAL', 'fixed_date', 2, 14, NULL, NULL, NULL, NULL, 1, 'none', true, true, 20, NULL),
  ('chinese_new_year', 'Chinees Nieuwjaar', 'Chinese New Year', 'Chinees Nieuwjaar', 'Chinese New Year', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-02-17", "2027": "2027-02-06"}', 1, 'none', true, true, 25, NULL),
  ('eid_al_fitr',      'Suikerfeest',       'Eid al-Fitr',      'Suikerfeest', 'Eid al-Fitr', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-03-20", "2027": "2027-03-09"}', 1, 'none', true, true, 40, NULL),
  ('good_friday',      'Goede Vrijdag',     'Good Friday',      'Goede Vrijdag', 'Good Friday', 'NL', 'easter_offset', NULL, NULL, NULL, NULL, -2, NULL, 1, 'none', true, true, 50, NULL),
  ('easter',           'Eerste Paasdag',    'Easter Sunday',    'Pasen', 'Easter', 'NL', 'easter_offset', NULL, NULL, NULL, NULL, 0, NULL, 2, 'none', true, true, 51, NULL),
  ('kings_day',        'Koningsdag',        'King''s Day',      'Koningsdag', 'King''s Day', 'NL', 'fixed_date', 4, 27, NULL, NULL, NULL, NULL, 1, 'sunday_to_saturday', true, true, 60, NULL),
  ('liberation_day',   'Bevrijdingsdag',    'Liberation Day',   'Bevrijdingsdag', 'Liberation Day', 'NL', 'fixed_date', 5, 5, NULL, NULL, NULL, NULL, 1, 'none', true, true, 70, NULL),
  ('mothers_day',      'Moederdag',         'Mother''s Day',    'Moederdag', 'Mother''s Day', 'NL', 'nth_weekday', 5, NULL, 2, 0, NULL, NULL, 1, 'none', true, true, 75, NULL),
  ('ascension_day',    'Hemelvaartsdag',    'Ascension Day',    'Hemelvaart', 'Ascension Day', 'NL', 'easter_offset', NULL, NULL, NULL, NULL, 39, NULL, 1, 'none', true, true, 80, NULL),
  ('pentecost',        'Eerste Pinksterdag','Whit Sunday',      'Pinksteren', 'Pentecost', 'NL', 'easter_offset', NULL, NULL, NULL, NULL, 49, NULL, 2, 'none', true, true, 85, NULL),
  ('eid_al_adha',      'Offerfeest',        'Eid al-Adha',      'Offerfeest', 'Eid al-Adha', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-05-27", "2027": "2027-05-16"}', 1, 'none', true, true, 90, NULL),
  ('grandparents_day', 'Grootouderdag',     'Grandparents'' Day', 'Grootouderdag', 'Grandparents'' Day', 'NL', 'fixed_date', 6, 4, NULL, NULL, NULL, NULL, 1, 'none', true, true, 100, NULL),
  ('fathers_day',      'Vaderdag',          'Father''s Day',    'Vaderdag', 'Father''s Day', 'NL', 'nth_weekday', 6, NULL, 3, 0, NULL, NULL, 1, 'none', true, true, 110, NULL),
  ('friendship_day',   'Internationale Vriendschapsdag', 'International Friendship Day', 'Internationale Vriendschapsdag', 'International Friendship Day', 'GLOBAL', 'fixed_date', 7, 30, NULL, NULL, NULL, NULL, 1, 'none', true, true, 130, NULL),
  ('animal_day',       'Dierendag',         'World Animal Day', 'Dierendag', 'World Animal Day', 'GLOBAL', 'fixed_date', 10, 4, NULL, NULL, NULL, NULL, 1, 'none', true, true, 160, NULL),
  ('diwali',           'Diwali',            'Diwali',           'Diwali', 'Diwali', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-11-08", "2027": "2027-10-29"}', 1, 'none', true, true, 175, NULL),
  ('hanukkah',         'Chanoeka',          'Hanukkah',         'Chanoeka', 'Hanukkah', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-12-04", "2027": "2027-12-24"}', 9, 'none', true, true, 195, NULL),
  ('sinterklaas',      'Sinterklaas',       'Sinterklaas',      'Sinterklaas', 'Sinterklaas', 'NL', 'fixed_date', 12, 5, NULL, NULL, NULL, NULL, 1, 'none', true, true, 200, NULL),
  ('christmas',        'Eerste Kerstdag',   'Christmas Day',    'Kerst', 'Christmas', 'NL', 'fixed_date', 12, 25, NULL, NULL, NULL, NULL, 2, 'none', true, true, 220, NULL),
  ('new_years_eve',    'Oudejaarsavond',    'New Year''s Eve',  'Oudejaarsavond', 'New Year''s Eve', 'NL', 'fixed_date', 12, 31, NULL, NULL, NULL, NULL, 1, 'none', true, true, 230, NULL),
  -- 15 optional (is_default = false: visible after the customer adds it)
  ('compliment_day',   'Complimentendag',   'Compliment Day',   'Complimentendag', 'Compliment Day', 'NL', 'fixed_date', 3, 1, NULL, NULL, NULL, NULL, 1, 'none', false, true, 30, NULL),
  ('womens_day',       'Internationale Vrouwendag', 'International Women''s Day', 'Internationale Vrouwendag', 'International Women''s Day', 'GLOBAL', 'fixed_date', 3, 8, NULL, NULL, NULL, NULL, 1, 'none', false, true, 35, NULL),
  ('passover',         'Pesach',            'Passover',         'Pesach', 'Passover', 'GLOBAL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-04-01", "2027": "2027-04-21"}', 9, 'none', false, true, 45, NULL),
  ('nursing_day',      'Dag van de Zorg',   'Nursing Day',      'Dag van de Zorg', 'Nursing Day', 'NL', 'fixed_date', 5, 12, NULL, NULL, NULL, NULL, 1, 'none', false, true, 76, NULL),
  ('families_day',     'Dag van het Gezin', 'International Day of Families', 'Dag van het Gezin', 'International Day of Families', 'GLOBAL', 'fixed_date', 5, 15, NULL, NULL, NULL, NULL, 1, 'none', false, true, 77, NULL),
  ('cleaners_day',     'Dag van de Schoonmaker', 'Cleaners'' Day', 'Dag van de Schoonmaker', 'Cleaners'' Day', 'NL', 'fixed_date', 6, 15, NULL, NULL, NULL, NULL, 1, 'nearest_weekday', false, true, 105, NULL),
  ('keti_koti',        'Keti Koti',         'Keti Koti',        'Keti Koti', 'Keti Koti', 'NL', 'fixed_date', 7, 1, NULL, NULL, NULL, NULL, 1, 'none', false, true, 120, NULL),
  ('neighbours_day',   'Burendag',          'Neighbours'' Day', 'Burendag', 'Neighbours'' Day', 'NL', 'explicit_dates', NULL, NULL, NULL, NULL, NULL, '{"2026": "2026-09-26", "2027": "2027-09-18"}', 1, 'none', false, true, 140, NULL),
  ('older_persons_day','Dag van de Ouderen','International Day of Older Persons', 'Dag van de Ouderen', 'International Day of Older Persons', 'GLOBAL', 'fixed_date', 10, 1, NULL, NULL, NULL, NULL, 1, 'none', false, true, 150, NULL),
  ('teachers_day',     'Dag van de Leraar', 'Teachers'' Day',   'Dag van de Leraar', 'Teachers'' Day', 'GLOBAL', 'fixed_date', 10, 5, NULL, NULL, NULL, NULL, 1, 'none', false, true, 165, NULL),
  ('carers_day',       'Dag van de Mantelzorg', 'Carers'' Day', 'Dag van de Mantelzorg', 'Carers'' Day', 'NL', 'fixed_date', 11, 10, NULL, NULL, NULL, NULL, 1, 'none', false, true, 180, NULL),
  ('saint_martin',     'Sint-Maarten',      'Saint Martin''s Day', 'Sint-Maarten', 'Saint Martin''s Day', 'NL', 'fixed_date', 11, 11, NULL, NULL, NULL, NULL, 1, 'none', false, true, 182, NULL),
  ('mens_day',         'Internationale Mannendag', 'International Men''s Day', 'Internationale Mannendag', 'International Men''s Day', 'GLOBAL', 'fixed_date', 11, 19, NULL, NULL, NULL, NULL, 1, 'none', false, true, 185, NULL),
  ('childrens_day',    'Wereldkinderdag',   'World Children''s Day', 'Wereldkinderdag', 'World Children''s Day', 'GLOBAL', 'fixed_date', 11, 20, NULL, NULL, NULL, NULL, 1, 'none', false, true, 187, NULL),
  ('volunteer_day',    'Nationale Vrijwilligersdag', 'National Volunteer Day', 'Nationale Vrijwilligersdag', 'National Volunteer Day', 'NL', 'fixed_date', 12, 7, NULL, NULL, NULL, NULL, 1, 'none', false, true, 205, NULL),
  -- Second days, now part of the two-day occasion above: retired, never deleted
  ('easter_monday_legacy',   'Tweede Paasdag',     'Easter Monday', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, 'easter'),
  ('whit_monday_legacy',     'Tweede Pinksterdag', 'Whit Monday',   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, 'pentecost'),
  ('boxing_day_legacy',      'Tweede Kerstdag',    'Boxing Day',    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, 'christmas'),
  -- Not in the catalogue: hidden except for a customer who follows it
  ('prinsjesdag',            'Prinsjesdag',        'Prinsjesdag (State Opening)', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL),
  ('christmas_eve',          'Kerstavond',         'Christmas Eve', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL),
  ('halloween',              'Halloween',          'Halloween',     NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL),
  ('black_friday',           'Black Friday',       'Black Friday',  NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL),
  ('thanksgiving_us',        'Thanksgiving (VS)',  'Thanksgiving (US)', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL),
  ('independence_day_us',    'Onafhankelijkheidsdag (VS)', 'Independence Day (US)', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, NULL, NULL);

-- 1) Give existing rows their library key, matched by name (oldest active row first; one row per key).
UPDATE gift_calendar_holidays h
SET library_key = l.library_key
FROM tmp_gc_library l
WHERE h.id = (
    SELECT h2.id FROM gift_calendar_holidays h2
    WHERE h2.library_key IS NULL
      AND (lower(btrim(h2.name_nl)) IN (lower(l.match_nl), lower(coalesce(l.name_nl, l.match_nl)))
        OR lower(btrim(h2.name_en)) IN (lower(l.match_en), lower(coalesce(l.name_en, l.match_en))))
    ORDER BY h2.active DESC, h2.sort_order, h2.created_at
    LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM gift_calendar_holidays h3 WHERE h3.library_key = l.library_key);

-- 2) Catalogue entries that exist: names, rule, span, visibility as in the brief (give_occasion_key and country are kept if already set).
UPDATE gift_calendar_holidays h
SET name_nl = l.name_nl, name_en = l.name_en,
    rule_type = l.rule_type, rule_month = l.rule_month, rule_day = l.rule_day, rule_nth = l.rule_nth, rule_weekday = l.rule_weekday,
    rule_easter_offset = l.rule_easter_offset, explicit_dates = l.explicit_dates,
    duration_days = l.duration_days, weekend_shift = l.weekend_shift,
    is_default = l.is_default, in_catalogue = true, active = true, merged_into = NULL, sort_order = l.sort_order, updated_at = now()
FROM tmp_gc_library l
WHERE h.library_key = l.library_key AND l.in_catalogue;

-- 3) Catalogue entries that do not exist yet.
INSERT INTO gift_calendar_holidays (library_key, name_nl, name_en, country_code, rule_type, rule_month, rule_day, rule_nth, rule_weekday, rule_easter_offset,
                                    explicit_dates, duration_days, weekend_shift, is_default, in_catalogue, active, sort_order)
SELECT l.library_key, l.name_nl, l.name_en, l.country_code, l.rule_type, l.rule_month, l.rule_day, l.rule_nth, l.rule_weekday, l.rule_easter_offset,
       l.explicit_dates, l.duration_days, l.weekend_shift, l.is_default, true, true, l.sort_order
FROM tmp_gc_library l
WHERE l.in_catalogue AND NOT EXISTS (SELECT 1 FROM gift_calendar_holidays h WHERE h.library_key = l.library_key);

-- 4) Second days: a customer who explicitly switched one ON follows the merged occasion (their own choice on the merged one wins).
INSERT INTO customer_holiday_preferences (customer_id, holiday_id, enabled)
SELECT DISTINCT p.customer_id, m.id, true
FROM tmp_gc_library l
JOIN gift_calendar_holidays old ON old.library_key = l.library_key
JOIN gift_calendar_holidays m   ON m.library_key = l.merge_into
JOIN customer_holiday_preferences p ON p.holiday_id = old.id AND p.enabled
WHERE l.merge_into IS NOT NULL
ON CONFLICT (customer_id, holiday_id) DO NOTHING;

-- 5) Purchases tagged to a second day now belong to the merged occasion's occurrence (tag columns only).
UPDATE lg_checkout_intents i SET calendar_moment_id = m.id
FROM tmp_gc_library l
JOIN gift_calendar_holidays old ON old.library_key = l.library_key
JOIN gift_calendar_holidays m   ON m.library_key = l.merge_into
WHERE l.merge_into IS NOT NULL AND i.calendar_moment_type = 'holiday' AND i.calendar_moment_id = old.id;

UPDATE gift_instances g SET calendar_moment_id = m.id
FROM tmp_gc_library l
JOIN gift_calendar_holidays old ON old.library_key = l.library_key
JOIN gift_calendar_holidays m   ON m.library_key = l.merge_into
WHERE l.merge_into IS NOT NULL AND g.calendar_moment_type = 'holiday' AND g.calendar_moment_id = old.id;

-- 6) Retire the second days.
UPDATE gift_calendar_holidays old
SET active = false, is_default = false, in_catalogue = false, merged_into = m.id, updated_at = now()
FROM tmp_gc_library l
JOIN gift_calendar_holidays m ON m.library_key = l.merge_into
WHERE old.library_key = l.library_key AND l.merge_into IS NOT NULL;

-- 7) Everything else that is not in the catalogue (the named ones above and any other row): off by default, hidden from the library, still
--    shown to a customer whose preference switched it on.
UPDATE gift_calendar_holidays h
SET is_default = false, in_catalogue = false, updated_at = now()
WHERE (h.library_key IS NULL OR h.library_key NOT IN (SELECT library_key FROM tmp_gc_library WHERE in_catalogue))
  AND h.merged_into IS NULL
  AND (h.in_catalogue OR h.is_default);

DROP TABLE IF EXISTS tmp_gc_library;

-- Brief wording "Add occasion" (EN): the LG CMS row overrides the app dictionary. Only the seeded old text changes.
UPDATE lg_cms_content SET value = 'Add occasion', updated_at = now()
WHERE key = 'calendar.add_date' AND locale = 'en' AND value = 'Add an occasion';
