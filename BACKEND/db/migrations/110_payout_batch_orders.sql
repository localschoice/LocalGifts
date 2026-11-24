-- ============================================================
-- Migration: 110_payout_batch_orders
-- Snapshot join: which orders are locked into which batch, and the exact
-- figures used at snapshot time (orders.* is never retroactively changed by
-- this, but keeping a copy here means a batch's numbers stay correct even
-- if the processing-fee estimation logic changes later).
--
-- The unique index on order_id is the double-counting guard — an order can
-- belong to at most one batch. Cancelling a batch (payout.service.js
-- #cancelBatch) DELETES its rows here (rather than soft-deleting them) so
-- the freed orders can be picked up by a future batch; this keeps the
-- index a plain uniqueness guarantee with no WHERE clause needed.
-- ============================================================

CREATE TABLE IF NOT EXISTS payout_batch_orders (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id             uuid NOT NULL REFERENCES payout_batches(id) ON DELETE CASCADE,
  order_id             uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount_cents         int  NOT NULL,
  processing_fee_cents int  NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_batch_orders_order_unique ON payout_batch_orders (order_id);
CREATE INDEX IF NOT EXISTS idx_payout_batch_orders_batch ON payout_batch_orders (batch_id);

ALTER TABLE payout_batch_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to payout_batch_orders"
  ON payout_batch_orders FOR ALL
  USING (auth.role() = 'service_role');
