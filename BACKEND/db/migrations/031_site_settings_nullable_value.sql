-- 031_site_settings_nullable_value.sql
-- Allow the value column to be NULL so clearFeatured can store SQL NULL
-- without violating the NOT NULL constraint. The application layer treats
-- NULL and JSON null identically (both mean "no selection").

ALTER TABLE site_settings ALTER COLUMN value DROP NOT NULL;
