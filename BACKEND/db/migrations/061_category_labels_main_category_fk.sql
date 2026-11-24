-- Link category_labels (subcategories) to main_categories instead of the enum,
-- and add is_active so subcategories can be activated/deactivated independently.

ALTER TABLE category_labels
  ADD COLUMN IF NOT EXISTS main_category_id uuid REFERENCES main_categories(id) ON DELETE RESTRICT;

ALTER TABLE category_labels
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
