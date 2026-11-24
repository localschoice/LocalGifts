-- Migration 147: lg_menu_items
-- Structured per-item price list for any business type (restaurant,
-- salon, florist, etc.). One row per menu item; category is a
-- hardcoded-enum text value (coffee/breakfast/lunch/drinks/sweets/other)
-- used for tab grouping on the customer page.

CREATE TABLE IF NOT EXISTS lg_menu_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id   UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  category      TEXT NOT NULL DEFAULT 'other',
  name_nl       TEXT NOT NULL,
  name_en       TEXT NOT NULL,
  description_nl TEXT,
  description_en TEXT,
  price         NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  image_url     TEXT,
  active        BOOLEAN NOT NULL DEFAULT true,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for the common query: all items for a location, ordered
CREATE INDEX IF NOT EXISTS lg_menu_items_location_idx
  ON lg_menu_items (location_id, sort_order);

-- Auto-update updated_at on row change
CREATE OR REPLACE FUNCTION update_lg_menu_items_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lg_menu_items_updated_at ON lg_menu_items;
CREATE TRIGGER trg_lg_menu_items_updated_at
  BEFORE UPDATE ON lg_menu_items
  FOR EACH ROW EXECUTE FUNCTION update_lg_menu_items_updated_at();

-- RLS: enable row-level security
ALTER TABLE lg_menu_items ENABLE ROW LEVEL SECURITY;

-- Public can read active items (customer-facing menu page)
CREATE POLICY "Public read active menu items"
  ON lg_menu_items FOR SELECT
  USING (active = true);

-- Note: all writes (INSERT/UPDATE/DELETE) go through the backend's
-- service-role key which bypasses RLS — no write policy needed here.

-- Ensure the location-menus storage bucket exists (created in 006,
-- but guard with INSERT … ON CONFLICT so re-running is safe).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'location-menus',
  'location-menus',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;
