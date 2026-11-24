-- Drop the legacy enum-based category_group columns and the enum type itself.
-- IMPORTANT: run `node scripts/seed-main-categories.js` BEFORE this migration —
-- it backfills category_labels.main_category_id and locations.main_category_id
-- from the old category_group values. Running this first would leave both
-- columns NULL with no way to recover the original grouping.

ALTER TABLE category_labels
  DROP CONSTRAINT IF EXISTS category_labels_name_category_group_key;

ALTER TABLE category_labels
  DROP COLUMN IF EXISTS category_group;

ALTER TABLE category_labels
  ADD CONSTRAINT category_labels_name_main_category_id_key UNIQUE (name, main_category_id);

ALTER TABLE locations
  DROP COLUMN IF EXISTS category_group;

DROP TYPE IF EXISTS location_category_group;
