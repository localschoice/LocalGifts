-- 150_category_name_nl.sql
--
-- Real gap found and fixed, direct user request: the admin-managed
-- category taxonomy (`main_categories`/`category_labels`,
-- localhost:3002/admin/categories) only ever stored ONE name per row — no
-- NL/EN split at all. The customer app's Dutch category labels ("Winkels",
-- "Eten & Drinken", etc.) were never actually coming from this table; they
-- were a separate, hand-written static dictionary
-- (local-gifts/src/lib/i18n/nl.js, `home.category.*` keys) that happened to
-- match the current 4 categories by coincidence — an admin renaming or
-- adding a category had zero effect on the Dutch label shown anywhere.
--
-- Adds `name_nl` alongside the existing `name` column (now treated as the
-- English name) on both tables — same nullable-then-backfilled pattern
-- `image_url`/`updated_at` used in migration 148. Backfilled from the
-- existing `name` so nothing regresses to blank; admin can then go in and
-- set the real Dutch text per row.

ALTER TABLE main_categories ADD COLUMN IF NOT EXISTS name_nl text;
ALTER TABLE category_labels ADD COLUMN IF NOT EXISTS name_nl text;

UPDATE main_categories SET name_nl = name WHERE name_nl IS NULL;
UPDATE category_labels SET name_nl = name WHERE name_nl IS NULL;
