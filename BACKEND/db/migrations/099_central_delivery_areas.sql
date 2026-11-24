-- ============================================================
-- Migration: 099_central_delivery_areas
--
-- Central, Admin-owned delivery-area management, replacing the vendor-owned
-- radius zones from 085_fulfilment_capacity_zones.sql. An area is defined
-- once (radius band from an Area/City center, or a postcode list) and can
-- be assigned to many locations; delivery_fee/minimum_order_amount/
-- estimated_delivery_minutes/enabled/priority are per-(area, location)
-- assignment, so editing the area definition automatically applies
-- everywhere it's assigned, while fee/min-order/ETA stay location-specific.
--
-- location_delivery_zones (085) and locations.delivery_minimum_order (084)
-- are superseded but left in place, unused, matching this codebase's
-- existing convention of not dropping columns/tables (see 085/086's own
-- header comments re: delivery_postcodes/delivery_fee from 084).
-- ============================================================

-- ---------- delivery_areas ----------
CREATE TABLE IF NOT EXISTS delivery_areas (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text          NOT NULL,

  -- The center point a radius band is measured from — either an Area's or
  -- a City's own (already admin-managed, see 076/077) coordinates.
  center_source   text          NOT NULL CHECK (center_source IN ('area', 'city')),
  center_area_id  uuid          REFERENCES areas(id) ON DELETE RESTRICT,
  center_city_id  uuid          REFERENCES cities(id) ON DELETE RESTRICT,

  match_type      text          NOT NULL CHECK (match_type IN ('radius', 'postcode')),
  -- Inclusive lower bound, exclusive upper bound — same convention as the
  -- old location_delivery_zones: a point at distance `d` km from the
  -- center matches when radius_min_km <= d < radius_max_km. NULL max = no
  -- outer bound.
  radius_min_km   numeric(6,2),
  radius_max_km   numeric(6,2),
  -- Normalized (upper-cased, whitespace-stripped) postcode allowlist —
  -- same normalization cart.service.js already applies to a cart's
  -- delivery_postcode.
  postcodes       text[],

  is_active       boolean       NOT NULL DEFAULT true,
  created_at      timestamptz   NOT NULL DEFAULT now(),
  updated_at      timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT delivery_areas_center_check CHECK (
    (center_source = 'area' AND center_area_id IS NOT NULL AND center_city_id IS NULL) OR
    (center_source = 'city' AND center_city_id IS NOT NULL AND center_area_id IS NULL)
  ),
  CONSTRAINT delivery_areas_match_fields_check CHECK (
    (match_type = 'radius' AND radius_min_km IS NOT NULL) OR
    (match_type = 'postcode' AND postcodes IS NOT NULL AND array_length(postcodes, 1) > 0)
  ),
  CONSTRAINT delivery_areas_radius_check CHECK (
    radius_min_km IS NULL OR (radius_min_km >= 0 AND (radius_max_km IS NULL OR radius_max_km > radius_min_km))
  )
);

CREATE INDEX IF NOT EXISTS idx_delivery_areas_center_area ON delivery_areas (center_area_id);
CREATE INDEX IF NOT EXISTS idx_delivery_areas_center_city ON delivery_areas (center_city_id);

DROP TRIGGER IF EXISTS delivery_areas_updated_at ON delivery_areas;
CREATE TRIGGER delivery_areas_updated_at
BEFORE UPDATE ON delivery_areas
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE delivery_areas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to delivery_areas"
  ON delivery_areas FOR ALL
  USING (auth.role() = 'service_role');

-- ---------- delivery_area_locations ----------
-- The assignment of a delivery_area to a location, plus everything that
-- stays location-specific: fee, minimum order, ETA, temporary
-- enable/disable, and priority for when multiple assigned areas match the
-- same address (lower priority number wins).
CREATE TABLE IF NOT EXISTS delivery_area_locations (
  id                        uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_area_id          uuid          NOT NULL REFERENCES delivery_areas(id) ON DELETE CASCADE,
  location_id               uuid          NOT NULL REFERENCES locations(id) ON DELETE CASCADE,

  delivery_fee              numeric(10,2) NOT NULL DEFAULT 0,
  minimum_order_amount      numeric(10,2) NOT NULL DEFAULT 0,
  estimated_delivery_minutes int,

  is_enabled                boolean       NOT NULL DEFAULT true,
  priority                  smallint      NOT NULL DEFAULT 0,

  created_at                timestamptz   NOT NULL DEFAULT now(),
  updated_at                timestamptz   NOT NULL DEFAULT now(),

  UNIQUE (delivery_area_id, location_id)
);

CREATE INDEX IF NOT EXISTS idx_delivery_area_locations_area ON delivery_area_locations (delivery_area_id);
CREATE INDEX IF NOT EXISTS idx_delivery_area_locations_location ON delivery_area_locations (location_id);

DROP TRIGGER IF EXISTS delivery_area_locations_updated_at ON delivery_area_locations;
CREATE TRIGGER delivery_area_locations_updated_at
BEFORE UPDATE ON delivery_area_locations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE delivery_area_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to delivery_area_locations"
  ON delivery_area_locations FOR ALL
  USING (auth.role() = 'service_role');

-- ---------- carts.delivery_area_id ----------
-- Snapshot of which central delivery area matched at selection time,
-- sibling to (and superseding) carts.delivery_zone_id from 086 — left in
-- place unused, same convention as everything else this migration
-- supersedes.
ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS delivery_area_id uuid REFERENCES delivery_areas(id) ON DELETE SET NULL;
