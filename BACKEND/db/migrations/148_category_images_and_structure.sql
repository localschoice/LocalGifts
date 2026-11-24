-- Migration: 148_category_images_and_structure
-- Adds image_url column to main_categories and category_labels
-- Widens gifts.category CHECK constraint to support new taxonomy values ('shops', 'services_care')

ALTER TABLE main_categories ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE main_categories ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
ALTER TABLE category_labels ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE category_labels ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Widen gifts.category check constraint to include 'shops' and 'services_care' alongside legacy values
ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_category_check;
ALTER TABLE gifts ADD CONSTRAINT gifts_category_check CHECK (
  category = ANY (ARRAY['groceries'::text, 'shops'::text, 'eat_drink'::text, 'experiences'::text, 'services'::text, 'services_care'::text])
);
