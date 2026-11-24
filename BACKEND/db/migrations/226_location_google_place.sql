-- 226: Store Page Google rating (ONE MASTER §08 "real Google provider rating when usable"). Admin links a location to its Google listing
-- (Place ID only - Google's terms allow storing Place IDs; the rating itself is read live and cached briefly in memory). Idempotent.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS google_place_id text;
COMMENT ON COLUMN locations.google_place_id IS 'Google Places ID of this business (Admin-linked); drives the Store Page Google rating.';
