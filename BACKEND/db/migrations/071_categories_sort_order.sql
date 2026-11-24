-- Drag-and-drop ordering for main categories and subcategories.
-- Position is server-assigned: new rows are appended at the last position,
-- and admins change positions only via the PATCH /reorder endpoints.

ALTER TABLE main_categories
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

ALTER TABLE category_labels
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

-- Backfill to match the previous display order (alphabetical).
WITH ordered AS (
  SELECT id, row_number() OVER (ORDER BY name) AS rn
  FROM main_categories
)
UPDATE main_categories m
SET sort_order = o.rn
FROM ordered o
WHERE m.id = o.id;

WITH ordered AS (
  SELECT id, row_number() OVER (ORDER BY main_category_id, name) AS rn
  FROM category_labels
)
UPDATE category_labels c
SET sort_order = o.rn
FROM ordered o
WHERE c.id = o.id;
