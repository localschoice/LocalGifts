-- Add category_group enum and column to locations table.
-- Nullable so existing rows are not broken; admin fills it in via the edit form.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'location_category_group') THEN
    CREATE TYPE location_category_group AS ENUM ('food', 'experiences', 'services');
  END IF;
END
$$;

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS category_group location_category_group;
