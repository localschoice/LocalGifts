-- Admin-manageable main categories, replacing the hardcoded location_category_group enum.
-- Same conventions as category_labels: open RLS (access controlled by Express requireAdmin).

CREATE TABLE IF NOT EXISTS main_categories (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL,
  slug       text        NOT NULL UNIQUE,
  is_active  boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE main_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Full access to main_categories"
  ON main_categories FOR ALL USING (true) WITH CHECK (true);
