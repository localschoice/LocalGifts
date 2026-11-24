-- ============================================================
-- Migration: 105_dine_in_fulfilment
-- Adds "On Location" (dine-in) as a real fulfilment channel alongside
-- Pickup and Delivery. locations.dine_in_available / offers.dine_in_available
-- already existed (074/081) as Discover-flow/admin-UI-only flags — this
-- migration is what actually lets the cart/order pipeline use them.
--
-- Slot generation reuses the same opening_hours + prep-buffer mechanism
-- pickup/delivery already use (see fulfilment.service.js), with its own
-- interval/prep-minutes settings so a vendor can run a different cadence
-- for the dining room than for the counter. Capacity is guest-count based
-- (dine_in_max_guests_per_slot, NULL = unlimited) rather than order-count
-- based, since a dine-in slot is really "how many covers can we seat".
--
-- table_number lives on orders (not carts) because it's vendor-assigned at
-- accept time, after the cart/order already exists — unlike the immutable
-- checkout-time snapshot fields in orders.fulfilment.
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS dine_in_slot_interval_minutes int NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS dine_in_max_guests_per_slot int,
  ADD COLUMN IF NOT EXISTS dine_in_prep_minutes int NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS dine_in_auto_accept_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dine_in_table_numbers_enabled boolean NOT NULL DEFAULT false;

-- ---------- carts: allow dine_in as a fulfilment method ----------
ALTER TABLE carts DROP CONSTRAINT IF EXISTS carts_fulfilment_method_check;
ALTER TABLE carts ADD CONSTRAINT carts_fulfilment_method_check
  CHECK (fulfilment_method IN ('pickup', 'delivery', 'dine_in'));

ALTER TABLE carts
  ADD COLUMN IF NOT EXISTS party_size int;

-- ---------- orders: table assignment + dine-in status ----------
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS table_number text;

ALTER TABLE orders DROP CONSTRAINT orders_status_check;

ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (
  status = ANY (ARRAY[
    'awaiting_payment', 'placed', 'payment_failed',
    'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'ready_for_dine_in',
    'completed', 'declined'
  ]::text[])
);
