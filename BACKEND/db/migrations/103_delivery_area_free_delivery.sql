-- ============================================================
-- Migration: 103_delivery_area_free_delivery
-- Free delivery threshold — a partner-editable field on the same
-- (delivery_area, location) assignment row minimum_order_amount already
-- lives on (099_central_delivery_areas.sql). Two columns rather than one
-- so the partner can enter/keep a threshold and still toggle the feature
-- off without losing the number, same pattern as locations.accepting_orders
-- being independent from pickup_available/delivery_available.
--
-- free_delivery_enabled: false by default — existing zones keep charging
--   their configured delivery_fee until a partner opts in.
-- free_delivery_threshold: nullable — no default guess at an amount; the
--   partner must set one before the toggle can be turned on (enforced in
--   business.availability.service.js#updateFreeDelivery, not here).
-- ============================================================

ALTER TABLE delivery_area_locations
  ADD COLUMN IF NOT EXISTS free_delivery_enabled   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS free_delivery_threshold numeric(10,2);
