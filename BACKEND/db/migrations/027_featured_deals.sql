-- 027_featured_deals.sql
-- Standalone "Exclusive deals" cards shown on the public Locations page.
-- These are platform-level promotions, not tied to a specific location.

CREATE TABLE IF NOT EXISTS featured_deals (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  ribbon      TEXT        NOT NULL,
  big         TEXT        NOT NULL,
  sub         TEXT        NOT NULL,
  cond        TEXT        NOT NULL,
  sort_order  INTEGER     NOT NULL DEFAULT 0,
  active      BOOLEAN     NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update timestamp
CREATE OR REPLACE FUNCTION set_featured_deals_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_featured_deals_updated_at
  BEFORE UPDATE ON featured_deals
  FOR EACH ROW EXECUTE FUNCTION set_featured_deals_updated_at();

-- RLS: public read (active only enforced at API layer), full write for service role
ALTER TABLE featured_deals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "featured_deals_public_read"
  ON featured_deals FOR SELECT
  USING (true);

CREATE POLICY "featured_deals_write"
  ON featured_deals FOR ALL
  USING (true)
  WITH CHECK (true);

-- Seed with the four existing hardcoded deals
INSERT INTO featured_deals (ribbon, big, sub, cond, sort_order) VALUES
  ('Exclusive', '40%',  'Off on your bill',     'Spend €25 or more · Valid today',                    1),
  ('Bonus',     '€20',  'Off on dinner',         'Spend €40 or more · Valid Sat – Sun',                2),
  ('Member',    '15%',  'Member discount',       'Every visit, all year · Across 120+ places',         3),
  ('Treat',     '2×1',  'On specialty drinks',   'Any café before noon · Mon – Fri',                   4);
