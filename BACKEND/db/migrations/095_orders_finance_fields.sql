-- ============================================================
-- Migration: 095_orders_finance_fields
-- Adds the columns the Business OS Finance & Payouts page
-- (/business/finance) needs to summarize an order's money movement.
--
-- Nothing before this migration ever recorded payment-processing cost or
-- refund amounts anywhere on `orders` — only the gross `amount_cents`
-- existed (088_orders_schema.sql). These are populated at the same two
-- points the money actually moves:
--
--   processing_fee_cents / net_amount_cents — stamped in markOrderPlaced()
--     the moment the Mollie webhook confirms payment (order.service.js),
--     using the flat estimate in constants/payments.js. Mollie doesn't
--     expose the real per-transaction fee on the payment webhook payload
--     without an extra settlements API call, so this is a configurable
--     estimate — see constants/payments.js for the caveat.
--
--   refunded_amount_cents / refunded_at — stamped in transitionOrderStatus()
--     right after the synchronous Mollie refund on decline succeeds
--     (already existed as a side effect; just wasn't persisted before).
-- ============================================================

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS processing_fee_cents  int         NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_amount_cents       int,
  ADD COLUMN IF NOT EXISTS refunded_amount_cents  int         NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at            timestamptz;

CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON orders (paid_at);
