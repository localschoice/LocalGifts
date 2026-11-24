-- Migration: 092_locations_profile_extensions.sql
-- Adds the two pieces of location data the Business OS "Profile" page
-- (admin/src/app/business/profile) needs that don't exist anywhere in the
-- schema yet. Everything else the Profile page edits (name, description,
-- why_selected_intro, address, city_id, coordinates, website, contact,
-- opening_hours, images, active) already exists on `locations`.

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS social_links jsonb NOT NULL DEFAULT '{}'::jsonb;
  -- shape: { instagram?, facebook?, tiktok? } — free-text URLs, validated client-side only

-- Per-date opening-hours overrides (closures or adjusted hours), e.g.
-- "Closed on Christmas Day" or "Open 10:00-14:00 on King's Day".
CREATE TABLE IF NOT EXISTS location_special_dates (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  date        date        NOT NULL,
  closed      boolean     NOT NULL DEFAULT true,
  open_time   time,       -- only meaningful when closed = false (adjusted hours that day)
  close_time  time,
  note        text,       -- e.g. "Christmas Day"
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE(location_id, date)
);

ALTER TABLE location_special_dates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to location_special_dates"
  ON location_special_dates FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_location_special_dates_location_id
  ON location_special_dates (location_id);
