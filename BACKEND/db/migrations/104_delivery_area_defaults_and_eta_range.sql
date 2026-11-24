-- ============================================================
-- Migration: 104_delivery_area_defaults_and_eta_range
--
-- Two additive changes, both following this codebase's convention of never
-- dropping/renaming existing columns:
--
-- 1. delivery_areas gains default_delivery_fee / default_minimum_order_amount
--    / default_eta_min_minutes / default_eta_max_minutes — values entered
--    once on the zone/area definition (Admin's "Add delivery zone" modal)
--    that seed a location's delivery_area_locations row the moment it's
--    assigned (see assignLocations() in admin.deliveryAreas.service.js).
--    They are NOT read at checkout — fee/min-order/ETA stay per-(area,
--    location) on delivery_area_locations, same as 099/103, so the
--    partner-editable free-delivery feature (103) is untouched. A zone's
--    defaults only matter at the moment of assignment; editing them later
--    does not retroactively change existing assignments.
--
-- 2. delivery_area_locations gains estimated_delivery_max_minutes, turning
--    the existing single estimated_delivery_minutes into the lower bound of
--    a min–max range (matches the "25–40 min" ETA the new zone UI shows).
-- ============================================================

ALTER TABLE delivery_areas
  ADD COLUMN IF NOT EXISTS default_delivery_fee         numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS default_minimum_order_amount numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS default_eta_min_minutes       int,
  ADD COLUMN IF NOT EXISTS default_eta_max_minutes       int;

ALTER TABLE delivery_areas
  ADD CONSTRAINT delivery_areas_default_eta_range_check
  CHECK (default_eta_max_minutes IS NULL OR default_eta_min_minutes IS NULL OR default_eta_max_minutes >= default_eta_min_minutes);

ALTER TABLE delivery_area_locations
  ADD COLUMN IF NOT EXISTS estimated_delivery_max_minutes int;

ALTER TABLE delivery_area_locations
  ADD CONSTRAINT delivery_area_locations_eta_range_check
  CHECK (estimated_delivery_max_minutes IS NULL OR estimated_delivery_minutes IS NULL OR estimated_delivery_max_minutes >= estimated_delivery_minutes);
