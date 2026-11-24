-- Add rating column to locations table (0–5 whole number, default 0)
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS rating smallint NOT NULL DEFAULT 0
    CHECK (rating >= 0 AND rating <= 5);

-- Backfill any existing rows to 0 (already the default, but explicit)
UPDATE locations SET rating = 0 WHERE rating IS NULL;
