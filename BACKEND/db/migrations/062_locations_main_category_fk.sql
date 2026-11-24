-- Link locations to the new main_categories table (replacing the enum column
-- location.category_group, dropped once seed-main-categories.js has backfilled this).

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS main_category_id uuid REFERENCES main_categories(id) ON DELETE SET NULL;
