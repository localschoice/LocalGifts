-- 026_site_settings.sql
-- Generic key/value settings table used for site-wide configuration.
-- First use: featured_location_id (the single location shown in the homepage hero).

CREATE TABLE IF NOT EXISTS site_settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL DEFAULT 'null',
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_by  TEXT
);

-- Auto-update timestamp
CREATE OR REPLACE FUNCTION set_site_settings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON site_settings
  FOR EACH ROW EXECUTE FUNCTION set_site_settings_updated_at();

-- RLS: public read, full write access (backend-only table, no user PII)
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "site_settings_public_read"
  ON site_settings FOR SELECT
  USING (true);

CREATE POLICY "site_settings_write"
  ON site_settings FOR ALL
  USING (true)
  WITH CHECK (true);

-- Seed the featured_location_id row so it always exists
INSERT INTO site_settings (key, value)
VALUES ('featured_location_id', 'null')
ON CONFLICT (key) DO NOTHING;
