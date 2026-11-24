-- ============================================================
-- Migration: 111_payout_clawbacks
-- A clawback records "order X was included in batch Y, but was refunded
-- afterward" — created the moment a late refund happens on an order that's
-- already been paid out (order.service.js#transitionOrderStatus, decline
-- branch, via payout.service.js#recordClawback). Reduces the NEXT payout
-- batch's payable amount; `applied_to_batch_id` is stamped once a
-- subsequent batch folds it in, so it's only ever counted once
-- (see idx_payout_clawbacks_unapplied).
-- ============================================================

CREATE TABLE IF NOT EXISTS payout_clawbacks (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id           uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  order_id             uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  source_batch_id      uuid NOT NULL REFERENCES payout_batches(id) ON DELETE RESTRICT,
  amount_cents         int  NOT NULL,   -- the refunded amount being clawed back
  reason               text NOT NULL,   -- e.g. 'Order #LC-XXXXXXXX refunded after payout on 2026-08-01'
  applied_to_batch_id  uuid REFERENCES payout_batches(id),
  applied_at           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_clawbacks_partner ON payout_clawbacks (partner_id);
CREATE INDEX IF NOT EXISTS idx_payout_clawbacks_unapplied
  ON payout_clawbacks (partner_id) WHERE applied_to_batch_id IS NULL;

ALTER TABLE payout_clawbacks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to payout_clawbacks"
  ON payout_clawbacks FOR ALL
  USING (auth.role() = 'service_role');
