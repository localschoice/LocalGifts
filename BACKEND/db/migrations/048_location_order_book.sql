-- ============================================================
-- Migration: 048_location_order_book
-- Adds general "Order direct" / "Book direct" vendor channels
-- at the location level. These are shared across all benefits
-- at a location; a benefit's action_type (see 049) decides
-- whether it points a customer at one of these channels.
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS order_link TEXT,
  ADD COLUMN IF NOT EXISTS order_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS book_link TEXT,
  ADD COLUMN IF NOT EXISTS book_active BOOLEAN DEFAULT true;
