-- ============================================================
-- Migration: 202_store_hours_and_gallery
-- A4 v2.1 (Store Page): split weekly hours, dated exceptions with date ranges, gallery categories.
--
-- Weekly hours. `locations.opening_hours` keeps its shape (one "HH:MM-HH:MM" string per day) because Locals Choice and the Admin forms
-- read it. `weekly_hours` is the new source of truth once a business saves the A4 editor: {"monday":[{"open":"12:00","close":"15:00"},
-- {"open":"17:00","close":"22:00"}],"tuesday":[],...}. An empty list = Closed. NULL = not set yet, use opening_hours as before, which is
-- why no backfill is needed. When weekly_hours is saved, opening_hours is rewritten as first open - last close per day (closed days
-- omitted) so old readers keep a sensible value.
--
-- Timezone. `locations.timezone` (migration 096, default Europe/Amsterdam) is reused, not added again.
--
-- Exceptions. `location_special_dates` gains `end_date` (NULL = single date; set = inclusive range) and `periods` (a list of intervals;
-- open_time/close_time stay filled with first open/last close for old readers). The old UNIQUE(location_id, date) has to go: a single
-- date is allowed to sit inside a range, and it would also block a single date equal to a range's first day. Replaced by:
--   * one single-date exception per date (partial unique index), and
--   * no overlapping date ranges (exclusion constraint).
-- A range and a single date never conflict, that is the precedence rule (single date > range > weekly).
--
-- Gallery. `locations.images` stays the ordered list every reader uses (images[0] = main photo). `image_meta` adds per-photo details
-- keyed by URL: {"<url>":{"category":"Terras","alt":"..."}}. A photo with no entry simply has no category.
--
-- RLS is already on for both tables (migration 200); nothing here opens access.
-- Safe to re-run. Apply BEFORE the backend release that selects these columns.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

ALTER TABLE locations ADD COLUMN IF NOT EXISTS weekly_hours jsonb;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS image_meta jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN locations.weekly_hours IS 'A4: per-day interval lists. NULL = use opening_hours. Empty list = Closed.';
COMMENT ON COLUMN locations.image_meta IS 'A4: per-photo category/alt keyed by the URL in locations.images.';

ALTER TABLE location_special_dates ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE location_special_dates ADD COLUMN IF NOT EXISTS periods jsonb;
ALTER TABLE location_special_dates ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE location_special_dates DROP CONSTRAINT IF EXISTS location_special_dates_location_id_date_key;
ALTER TABLE location_special_dates DROP CONSTRAINT IF EXISTS location_special_dates_end_after_start;
ALTER TABLE location_special_dates ADD CONSTRAINT location_special_dates_end_after_start CHECK (end_date IS NULL OR end_date > date);

CREATE UNIQUE INDEX IF NOT EXISTS uq_location_special_dates_single
  ON location_special_dates (location_id, date) WHERE end_date IS NULL;

ALTER TABLE location_special_dates DROP CONSTRAINT IF EXISTS location_special_dates_no_range_overlap;
ALTER TABLE location_special_dates ADD CONSTRAINT location_special_dates_no_range_overlap
  EXCLUDE USING gist (location_id WITH =, daterange(date, end_date, '[]') WITH &&) WHERE (end_date IS NOT NULL);

COMMIT;

NOTIFY pgrst, 'reload schema';
