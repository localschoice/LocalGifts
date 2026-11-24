-- Admin-manageable Areas and Cities, replacing the synthetic distinct-city
-- wrapper the public /api/areas endpoint used to fake around locations.city.

CREATE TABLE IF NOT EXISTS areas (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL,
  slug       text        NOT NULL UNIQUE,
  is_active  boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cities (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL,
  slug       text        NOT NULL,
  area_id    uuid        NOT NULL REFERENCES areas(id) ON DELETE RESTRICT,
  is_active  boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, area_id)
);

ALTER TABLE areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Full access to areas"
  ON areas FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Full access to cities"
  ON cities FOR ALL USING (true) WITH CHECK (true);
