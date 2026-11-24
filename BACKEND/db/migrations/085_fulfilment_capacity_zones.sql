-- ============================================================
-- Migration: 085_fulfilment_capacity_zones
-- Business OS "Availability & Fulfilment" page — capacity config and
-- radius-based delivery zones, layered on top of 084_fulfilment_schema.
--
-- Delivery zones are concentric radius bands (km from locations.coordinates),
-- not the postcode-prefix list from 084 — that column is left in place
-- (unused by this feature) rather than dropped, since reconciling it with
-- the customer-facing fulfilment-options/cart endpoints is deferred to a
-- later change. Matching a customer's picked address to a zone is a
-- straight haversine-distance-from-locations.coordinates computation
-- (see services/business.availability.service.js matchDeliveryZone) —
-- zones are validated at write-time to never overlap, so that lookup is
-- always unambiguous once it's wired up.
-- ============================================================

ALTER TABLE locations
  -- "Orders per {fulfilment_slot_interval_minutes} min" cap shown on the
  -- Availability & Fulfilment page. Config only for now — v1 has no real
  -- per-slot booking/decrement (see fulfilment.service.js), so this isn't
  -- enforced against live orders yet.
  ADD COLUMN IF NOT EXISTS fulfilment_capacity_per_slot int NOT NULL DEFAULT 8,
  -- How many days ahead a customer can schedule an order for. v1's slot
  -- generation only supports today/tomorrow regardless of this value —
  -- it's captured now so the partner-facing setting exists ahead of that
  -- date-range expansion.
  ADD COLUMN IF NOT EXISTS fulfilment_schedule_horizon_days int NOT NULL DEFAULT 7;

-- ---------- location_delivery_zones ----------
CREATE TABLE IF NOT EXISTS location_delivery_zones (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id    uuid          NOT NULL REFERENCES locations(id) ON DELETE CASCADE,

  name           text          NOT NULL,
  -- Inclusive lower bound, exclusive upper bound: a customer at distance
  -- `d` km matches when radius_min_km <= d < radius_max_km. NULL max = no
  -- outer bound ("7km and beyond").
  radius_min_km  numeric(6,2)  NOT NULL DEFAULT 0,
  radius_max_km  numeric(6,2),
  fee            numeric(10,2) NOT NULL DEFAULT 0,
  status         text          NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  sort_order     smallint      NOT NULL DEFAULT 0,

  created_at     timestamptz   NOT NULL DEFAULT now(),
  updated_at     timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT location_delivery_zones_radius_check
    CHECK (radius_min_km >= 0 AND (radius_max_km IS NULL OR radius_max_km > radius_min_km))
);

CREATE INDEX IF NOT EXISTS idx_location_delivery_zones_location ON location_delivery_zones (location_id);

DROP TRIGGER IF EXISTS location_delivery_zones_updated_at ON location_delivery_zones;
CREATE TRIGGER location_delivery_zones_updated_at
BEFORE UPDATE ON location_delivery_zones
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE location_delivery_zones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to location_delivery_zones"
  ON location_delivery_zones FOR ALL
  USING (auth.role() = 'service_role');
