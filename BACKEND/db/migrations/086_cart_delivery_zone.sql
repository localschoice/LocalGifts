-- ============================================================
-- Migration: 086_cart_delivery_zone
-- Wires the radius-based delivery zones (085) into the customer-facing
-- cart fulfilment selection. A cart's delivery point is now stored as
-- lat/lng (matched against location_delivery_zones via haversine
-- distance in services/fulfilment.service.js), plus which zone matched —
-- superseding locations.delivery_postcodes/delivery_fee as the source of
-- truth for delivery eligibility and fee. Those flat columns are left in
-- place (harmless, unused) rather than dropped.
-- ============================================================

ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS delivery_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS delivery_lng numeric(9,6),
  -- Snapshot of which zone matched at selection time — kept even if the
  -- zone is later edited/deleted (ON DELETE SET NULL), same spirit as
  -- unit_price_snapshot/delivery_fee_snapshot: don't let a later config
  -- change silently rewrite history for an already-placed order.
  ADD COLUMN IF NOT EXISTS delivery_zone_id uuid REFERENCES location_delivery_zones(id) ON DELETE SET NULL;
