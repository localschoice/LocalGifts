-- ============================================================
-- Migration: 198_main_category_descriptions
-- Client review 26 Oct: the one-line slogan under each main category on Home ("Lekker & dichtbij.") used to live in the app's code.
-- It is now a real, admin-editable field on the category (NL + EN), read from /api/categories like the name and the picture.
-- Seeded with the client's final Home 1.0 slogans for the four launch categories (matched by slug). Safe to re-run.
-- ============================================================
ALTER TABLE main_categories
  ADD COLUMN IF NOT EXISTS description_nl text,
  ADD COLUMN IF NOT EXISTS description_en text;

UPDATE main_categories SET description_nl = 'Van alledaags tot uniek.',          description_en = 'From everyday essentials to unique finds.' WHERE slug = 'shops'         AND description_en IS NULL;
UPDATE main_categories SET description_nl = 'Lekker & dichtbij.',                description_en = 'Great flavours, close to home.'           WHERE slug = 'eat-drink'     AND description_en IS NULL;
UPDATE main_categories SET description_nl = 'Iets leuks beleven.',               description_en = 'Find something fun to do.'                WHERE slug = 'experiences'   AND description_en IS NULL;
UPDATE main_categories SET description_nl = 'Van praktisch tot ontspannen.',     description_en = 'From practical help to relaxation.'       WHERE slug = 'services-care' AND description_en IS NULL;
