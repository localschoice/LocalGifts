-- Drop the legacy free-text locations.city column.
-- IMPORTANT: run `node scripts/seed-cities-from-locations.js` BEFORE this migration —
-- it creates Area/City rows from the existing free-text values and backfills
-- locations.city_id. Running this first would lose the original city text with
-- no way to recover it.

ALTER TABLE locations
  DROP COLUMN IF EXISTS city;
