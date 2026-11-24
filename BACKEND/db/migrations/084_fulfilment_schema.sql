-- ============================================================
-- Migration: 084_fulfilment_schema
-- Pickup/Delivery fulfilment step — the screen between Cart and
-- Checkout. Checkout/payment and order tracking are still separate,
-- later work; this migration only lets a cart record its chosen
-- method, delivery address/postcode, time slot, and fee snapshot.
--
-- Delivery area is a postcode-prefix allowlist (no geocoding
-- dependency); delivery fee is flat per location, same pattern as
-- packaging_fee. Time slots are generated at request time from
-- opening_hours + a prep buffer — there is no real per-slot capacity
-- booking in v1 (see fulfilment.service.js); capacity is re-verified
-- at actual checkout instead.
-- ============================================================

-- locations.pickup_available / delivery_available already exist
-- (074_fulfilment_pickup_delivery.sql) and describe which channels a
-- location supports at all — reused as-is here.
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS delivery_fee numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_minimum_order numeric(10,2) NOT NULL DEFAULT 0,
  -- Postcode prefixes served, e.g. {"2011","2012"}. Empty = delivery
  -- configured but no area set yet (nothing is eligible).
  ADD COLUMN IF NOT EXISTS delivery_postcodes text[] NOT NULL DEFAULT '{}',
  -- Buffer (minutes) added to "now" before the earliest bookable slot
  -- on today's schedule.
  ADD COLUMN IF NOT EXISTS fulfilment_prep_minutes int NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS fulfilment_slot_interval_minutes int NOT NULL DEFAULT 15;

-- ---------- carts: chosen fulfilment ----------
ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS fulfilment_method text CHECK (fulfilment_method IN ('pickup', 'delivery')),
  -- Free-text per-order address (no address book in v1) — null for pickup.
  ADD COLUMN IF NOT EXISTS delivery_address text,
  -- Parsed/entered separately from delivery_address for the area check.
  ADD COLUMN IF NOT EXISTS delivery_postcode text,
  ADD COLUMN IF NOT EXISTS slot_date date,
  ADD COLUMN IF NOT EXISTS slot_time time,
  -- Snapshotted at selection time, same "don't silently change under
  -- the customer" rule as cart_items.unit_price_snapshot. 0 for pickup.
  ADD COLUMN IF NOT EXISTS delivery_fee_snapshot numeric(10,2);
