-- ============================================================
-- Migration: 010_pass_display_fields
-- Adds name, description, and price_cents to passes so that
-- each pass record is self-contained per the requirements doc.
-- ============================================================

ALTER TABLE passes
  ADD COLUMN name        TEXT NOT NULL DEFAULT '',
  ADD COLUMN description TEXT NOT NULL DEFAULT '',
  ADD COLUMN price_cents INT  NOT NULL DEFAULT 0;

-- Remove the temporary defaults (columns will be populated by insertPass)
ALTER TABLE passes
  ALTER COLUMN name        DROP DEFAULT,
  ALTER COLUMN description DROP DEFAULT,
  ALTER COLUMN price_cents DROP DEFAULT;
