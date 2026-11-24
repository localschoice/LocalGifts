-- ============================================================
-- Migration: 049_deals_action_type
-- Adds the fulfillment action for a benefit:
--   scan   - physical redemption via the QR claim flow (default)
--   order  - sends the customer to the location's order_link
--   book   - sends the customer to the location's book_link
--
-- Direct Benefit deals are restricted to 'scan' at the
-- application layer (BACKEND/controllers/admin.deals.controller.js).
--
-- Idempotent: safe to re-run (ADD COLUMN uses IF NOT EXISTS).
-- ============================================================

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS action_type VARCHAR(10)
    CHECK (action_type IN ('scan', 'order', 'book'))
    DEFAULT 'scan';
