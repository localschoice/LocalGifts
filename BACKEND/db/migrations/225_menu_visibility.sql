-- 225: Developer Addendum 16 Nov 2026 (point 2) - Menu & Prices visibility. Once its Structured Menu is approved, a LIVE business chooses
-- which approved, non-empty formats the public Store Page shows: both, Photo Menu only, or Structured Menu only. Visibility only: it never
-- deletes either format and needs no fresh content approval. Idempotent.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS menu_visibility text NOT NULL DEFAULT 'both';
DO $$ BEGIN
  ALTER TABLE locations ADD CONSTRAINT locations_menu_visibility_check CHECK (menu_visibility IN ('both', 'photos', 'list'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
