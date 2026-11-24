-- ============================================================
-- Migration: 050_location_opening_hours_default
-- The admin dashboard previously had no UI for opening_hours, so
-- most existing locations have it NULL — which the public frontend
-- (getTodayHours / isLocationOpenNow) treats as "closed" for every day.
-- Since there was never a way to configure it, treat unset as
-- "open every day, anytime (24 hours)" instead, and set that as the
-- column default so new rows created without the admin form filling
-- it in behave the same way.
--
-- Idempotent: safe to re-run.
-- ============================================================

ALTER TABLE locations
  ALTER COLUMN opening_hours SET DEFAULT '{
    "monday":"00:00-23:59", "tuesday":"00:00-23:59", "wednesday":"00:00-23:59",
    "thursday":"00:00-23:59", "friday":"00:00-23:59", "saturday":"00:00-23:59",
    "sunday":"00:00-23:59"
  }'::jsonb;

UPDATE locations
SET opening_hours = '{
    "monday":"00:00-23:59", "tuesday":"00:00-23:59", "wednesday":"00:00-23:59",
    "thursday":"00:00-23:59", "friday":"00:00-23:59", "saturday":"00:00-23:59",
    "sunday":"00:00-23:59"
  }'::jsonb
WHERE opening_hours IS NULL;
