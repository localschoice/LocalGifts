-- Optional map coordinates for a city, so the admin can pin its centre on a map.
ALTER TABLE cities ADD COLUMN IF NOT EXISTS coordinates jsonb;
