-- Add rating_count column to locations table
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS rating_count integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0);
