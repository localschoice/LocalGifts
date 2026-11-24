-- Link locations to the new cities table (replacing the free-text locations.city
-- column, dropped once scripts/seed-cities-from-locations.js has backfilled this).

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS city_id uuid REFERENCES cities(id) ON DELETE SET NULL;
