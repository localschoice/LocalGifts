-- ============================================================
-- Migration: 135_lg_cms_content
-- Project:   LocalGifts
-- Creates the lg_cms_content table for LG-specific copy across
-- all locales, with an auto-updated updated_at trigger.
-- ============================================================

CREATE TABLE lg_cms_content (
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

CREATE OR REPLACE FUNCTION set_lg_cms_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER lg_cms_updated_at
BEFORE UPDATE ON lg_cms_content
FOR EACH ROW EXECUTE FUNCTION set_lg_cms_updated_at();

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE lg_cms_content ENABLE ROW LEVEL SECURITY;

-- Public can read all CMS content
CREATE POLICY "Public read access to lg_cms_content"
ON lg_cms_content FOR SELECT
USING (true);

-- Authenticated users (admins) have full access
CREATE POLICY "Authenticated users have full access to lg_cms_content"
ON lg_cms_content FOR ALL
USING (auth.role() = 'authenticated');
