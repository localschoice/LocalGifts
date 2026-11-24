-- ============================================================
-- Migration: 014_cms_content
-- Project:   Locals Choice
-- Creates the cms_content table for admin-managed copy across
-- all locales, with an auto-updated updated_at trigger.
-- ============================================================

CREATE TABLE cms_content (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key          text        NOT NULL,
  locale       text        NOT NULL CHECK (locale IN ('nl', 'en')),
  value        text        NOT NULL,
  content_type text        NOT NULL CHECK (content_type IN ('text', 'richtext', 'url', 'email')),
  max_length   int,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text,
  UNIQUE(key, locale)
);

CREATE OR REPLACE FUNCTION set_cms_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cms_updated_at
BEFORE UPDATE ON cms_content
FOR EACH ROW EXECUTE FUNCTION set_cms_updated_at();

-- ============================================================
-- Row Level Security
-- Service role bypasses RLS entirely — policies govern client access only.
-- ============================================================

ALTER TABLE cms_content ENABLE ROW LEVEL SECURITY;

-- Public can read all CMS content (used by the frontend to render copy)
CREATE POLICY "Public read access to cms_content"
ON cms_content FOR SELECT
USING (true);

-- Authenticated users (admins) have full access to manage CMS content
CREATE POLICY "Authenticated users have full access to cms_content"
ON cms_content FOR ALL
USING (auth.role() = 'authenticated');
