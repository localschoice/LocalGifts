-- Migration: 102_location_special_dates_public_read.sql
-- 092_locations_profile_extensions.sql enabled RLS on location_special_dates but only
-- granted service_role access, so the public customer-facing API (GET /api/locations,
-- GET /api/locations/:slug — which query with the anon/publishable key, see
-- BACKEND/config/supabase.js) always got an empty special_dates array back, even for
-- locations with saved special dates. Business OS's Profile page (service-role key) was
-- unaffected, which is why partners could save dates but customers never saw them.
--
-- Mirrors the "Public read access to active locations" policy on `locations` itself
-- (003_locations_deals.sql) — special dates are only publicly readable for locations
-- that are themselves publicly visible.

CREATE POLICY "Public read access to special dates of active locations"
  ON location_special_dates FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM locations l
      WHERE l.id = location_special_dates.location_id
        AND l.active = true
    )
  );
