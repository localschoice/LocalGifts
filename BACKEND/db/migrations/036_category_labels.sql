-- Structured category label management.
-- Replaces free-text category field with managed labels linked to category groups.
-- Each location gets one primary label and optional secondary labels.

CREATE TABLE IF NOT EXISTS category_labels (
  id             uuid                    PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text                    NOT NULL,
  category_group location_category_group NOT NULL,
  created_at     timestamptz             NOT NULL DEFAULT now(),
  UNIQUE (name, category_group)
);

-- primary_label_id is nullable so existing locations without a label are still valid
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS primary_label_id uuid REFERENCES category_labels(id) ON DELETE SET NULL;

-- Drop NOT NULL from legacy category column — it will be populated from the label name
-- going forward but existing rows can stay as-is
ALTER TABLE locations
  ALTER COLUMN category DROP NOT NULL;

-- Junction table for optional secondary labels
CREATE TABLE IF NOT EXISTS location_secondary_labels (
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  label_id    uuid NOT NULL REFERENCES category_labels(id) ON DELETE CASCADE,
  PRIMARY KEY (location_id, label_id)
);

-- RLS: public read, authenticated full access
ALTER TABLE category_labels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read access to category_labels"
  ON category_labels FOR SELECT USING (true);

CREATE POLICY "Authenticated users have full access to category_labels"
  ON category_labels FOR ALL USING (auth.role() = 'authenticated');

ALTER TABLE location_secondary_labels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read access to location_secondary_labels"
  ON location_secondary_labels FOR SELECT USING (true);

CREATE POLICY "Authenticated users have full access to location_secondary_labels"
  ON location_secondary_labels FOR ALL USING (auth.role() = 'authenticated');
