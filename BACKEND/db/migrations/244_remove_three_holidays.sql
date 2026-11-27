-- ============================================================
-- Migration: 244_remove_three_holidays
-- Client request 27 Nov 2026: "Remove these holidays completely: Prinsjesdag, Halloween, Onafhankelijkheidsdag VS".
--
-- Migration 243 kept these three as hidden, non-catalogue rows (still visible to a customer who followed them). They are now deleted outright,
-- so nobody sees them anywhere (calendar, library, settings, reminders, Admin holiday list).
-- Every reference is removed first:
--   * customer_holiday_preferences   follows / reminder offsets (also ON DELETE CASCADE, removed explicitly for clarity)
--   * gift_calendar_holidays.merged_into  (ON DELETE SET NULL; cleared explicitly)
--   * lg_checkout_intents / gift_instances calendar tag (calendar_moment_type/id/year; no FK): only the three tag columns are cleared, the
--     purchase, payment and Gift itself are untouched - the Gift simply no longer belongs to a calendar moment
--   * activities: calendar reminder notifications whose dedup key is cal-reminder:holiday:<id>:... (jobs/lgCalendarReminders.js)
-- Live check 27 Nov 2026 (read-only): the three rows exist (library_key prinsjesdag / halloween / independence_day_us), with 0 preferences,
-- 0 tagged checkout intents, 0 tagged Gifts, 0 reminder activities. Safe to re-run.
-- ============================================================

DROP TABLE IF EXISTS tmp_gc_removed;
CREATE TEMP TABLE tmp_gc_removed AS
SELECT id FROM gift_calendar_holidays
WHERE library_key IN ('prinsjesdag', 'halloween', 'independence_day_us')
   OR lower(btrim(name_nl)) IN ('prinsjesdag', 'halloween', 'onafhankelijkheidsdag (vs)')
   OR lower(btrim(name_en)) IN ('prinsjesdag (state opening)', 'halloween', 'independence day (us)');

DELETE FROM customer_holiday_preferences WHERE holiday_id IN (SELECT id FROM tmp_gc_removed);

UPDATE gift_calendar_holidays SET merged_into = NULL, updated_at = now() WHERE merged_into IN (SELECT id FROM tmp_gc_removed);

UPDATE lg_checkout_intents SET calendar_moment_type = NULL, calendar_moment_id = NULL, calendar_moment_year = NULL
WHERE calendar_moment_type = 'holiday' AND calendar_moment_id IN (SELECT id FROM tmp_gc_removed);

UPDATE gift_instances SET calendar_moment_type = NULL, calendar_moment_id = NULL, calendar_moment_year = NULL
WHERE calendar_moment_type = 'holiday' AND calendar_moment_id IN (SELECT id FROM tmp_gc_removed);

DO $$
BEGIN
  IF to_regclass('public.activities') IS NOT NULL THEN
    DELETE FROM activities a USING tmp_gc_removed r WHERE a.dedup_key LIKE 'cal-reminder:holiday:' || r.id::text || ':%';
  END IF;
END $$;

DELETE FROM gift_calendar_holidays WHERE id IN (SELECT id FROM tmp_gc_removed);

DROP TABLE IF EXISTS tmp_gc_removed;
