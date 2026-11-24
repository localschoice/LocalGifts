-- Create locations table
CREATE TABLE IF NOT EXISTS locations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text UNIQUE NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    description_nl text NOT NULL,
    description_en text NOT NULL,
    address text NOT NULL,
    city text NOT NULL,
    coordinates jsonb,
    opening_hours jsonb,
    contact jsonb,
    website text,
    images jsonb NOT NULL DEFAULT '[]'::jsonb,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Create deals table
CREATE TABLE IF NOT EXISTS deals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    position smallint NOT NULL CHECK (position IN (1, 2, 3)),
    title text NOT NULL,
    description text,
    spend_threshold numeric(10,2) NOT NULL,
    trigger_moment text NOT NULL,
    benefit text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(location_id, position)
);

-- Function to auto-update updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN 
    NEW.updated_at = now(); 
    RETURN NEW; 
END;
$$ LANGUAGE plpgsql;

-- Trigger for locations table
DROP TRIGGER IF EXISTS locations_updated_at ON locations;
CREATE TRIGGER locations_updated_at
BEFORE UPDATE ON locations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Enable Row Level Security
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

-- RLS Policies for locations
-- Public can view active locations
CREATE POLICY "Public read access to active locations"
ON locations FOR SELECT
USING (active = true);

-- Authenticated users (like admins) have full access to locations
CREATE POLICY "Authenticated users have full access to locations"
ON locations FOR ALL
USING (auth.role() = 'authenticated');

-- RLS Policies for deals
-- Public can view active deals
CREATE POLICY "Public read access to active deals"
ON deals FOR SELECT
USING (active = true);

-- Authenticated users (like admins) have full access to deals
CREATE POLICY "Authenticated users have full access to deals"
ON deals FOR ALL
USING (auth.role() = 'authenticated');
