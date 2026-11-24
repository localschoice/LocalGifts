-- Optional map coordinates for an area, so the admin can pin its centre on a map.
ALTER TABLE areas ADD COLUMN IF NOT EXISTS coordinates jsonb;
