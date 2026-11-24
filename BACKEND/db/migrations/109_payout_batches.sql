-- ============================================================
-- Migration: 109_payout_batches
-- Admin-created payout batches — one batch = one partner + one snapshot of
-- qualifying orders taken at creation time (see payout_batch_orders, 110).
-- Money moves manually outside the system (bank transfer); "paid" just
-- records that fact (reference + date), it doesn't move any money itself.
-- Per-partner (not per-location) since bank details are per-partner — a
-- partner with several locations gets one combined batch/transfer.
-- ============================================================

CREATE TABLE IF NOT EXISTS payout_batches (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id            uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  status                text NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'paid', 'cancelled')),
  gross_cents           int  NOT NULL,             -- sum of qualifying orders' amount_cents
  processing_fee_cents  int  NOT NULL,             -- sum of orders' processing_fee_cents
  commission_cents      int  NOT NULL DEFAULT 0,   -- from LC_COMMISSION_PERCENT at creation time
  clawback_cents        int  NOT NULL DEFAULT 0,   -- unapplied clawbacks folded in at creation
  payable_cents         int  NOT NULL,             -- gross - fee - commission - clawback, the actual transfer amount
  period_from           timestamptz NOT NULL,      -- earliest included order's paid_at
  period_to             timestamptz NOT NULL,      -- batch creation time (cutoff)
  reference             text,                      -- bank transfer reference, set on mark-paid
  paid_at               timestamptz,
  created_by            uuid REFERENCES admin_users(id), -- admin who created it
  paid_by               uuid REFERENCES admin_users(id), -- admin who marked it paid
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_batches_partner ON payout_batches (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_batches_status ON payout_batches (status);

ALTER TABLE payout_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to payout_batches"
  ON payout_batches FOR ALL
  USING (auth.role() = 'service_role');
