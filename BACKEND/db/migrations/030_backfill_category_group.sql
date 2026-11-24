-- Backfill existing locations that pre-date the category_group column.
-- Sets them to 'food' as a safe default; update individually via the admin UI if needed.

UPDATE locations
SET category_group = 'food'
WHERE category_group IS NULL;
