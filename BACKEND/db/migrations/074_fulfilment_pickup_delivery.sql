-- ============================================================
-- Migration: 074_fulfilment_pickup_delivery
-- Adds pickup/delivery/dine-in fulfilment flags on both the location
-- and the benefit (deal). A location's flag says the location offers
-- the channel at all; a benefit's flag says that specific benefit
-- can be redeemed via that channel. dine_in_available is independent
-- of a deal's action_type = 'scan' (which drives the physical QR
-- redemption flow, not the Discover-flow fulfilment filter).
--
-- Also fixes order_link consistency: order_active/book_active
-- must not be true while the matching link is empty, since that
-- silently breaks Order/Delivery matching on the frontend. Existing
-- rows in that inconsistent state are turned off rather than left
-- broken; going forward the application layer enforces the rule.
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS pickup_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delivery_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dine_in_available BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS pickup_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delivery_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dine_in_available BOOLEAN NOT NULL DEFAULT false;

UPDATE locations
  SET order_active = false
  WHERE order_active = true AND (order_link IS NULL OR btrim(order_link) = '');

UPDATE locations
  SET book_active = false
  WHERE book_active = true AND (book_link IS NULL OR btrim(book_link) = '');
