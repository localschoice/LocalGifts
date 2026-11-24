-- ============================================================
-- Migration: 196_lg_payout_requests
-- LocalGifts 1.0 brief: "Request payouts. Payout requests are available from EUR 50 in eligible balance, either partially or in full."
--
-- A business-requested payout is an ordinary lg_payout_batches row (status 'pending', exactly what an admin-created batch is), so Admin's existing
-- "mark paid" / "cancel" flow, the paid-email and the business's payout history all work unchanged. These two columns only say that the business
-- asked for it (and when), so Admin can tell a request from a batch it created itself. created_by stays NULL for a request.
-- ============================================================

ALTER TABLE lg_payout_batches
  ADD COLUMN IF NOT EXISTS requested_by_partner boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS requested_at         timestamptz;

CREATE INDEX IF NOT EXISTS idx_lg_payout_batches_requested
  ON lg_payout_batches(requested_at DESC) WHERE requested_by_partner AND status = 'pending';
