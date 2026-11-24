-- Migration: 157_lg_payouts
--
-- Pre-launch QA fix (point 27, "Complete money flow") — closes
-- docs/KNOWN_ISSUES.md #32: LocalGifts had no payout/settlement mechanism
-- at all. Mirrors the existing LocalsChoice payout system's real, proven
-- structure (109_payout_batches.sql / 110_payout_batch_orders.sql) —
-- same shape, keyed to `gift_instances` instead of `orders` — rather than
-- inventing a new pattern.
--
-- Real, deliberate differences from the LC schema, not oversights:
--   1. No `processing_fee_cents` column — gift_instances/payments never
--      tracked a per-transaction Mollie fee estimate the way orders does
--      (confirmed: zero references anywhere in the LG schema). Payable is
--      gross minus commission only.
--   2. No LG-specific clawback table. A qualifying gift_instance is one
--      with status='redeemed' (project-owner decision, 2026-09-23: payout
--      only on redemption, not on purchase) — and REFUND_ELIGIBLE_STATUSES
--      (constants/localgifts.js) structurally EXCLUDES 'redeemed' already.
--      A gift can never be refunded after it qualifies for payout, so the
--      "refund after already paid out" scenario LC's clawback table exists
--      for is structurally unreachable here. Not built to avoid dead code;
--      revisit if refund eligibility rules ever change.
--   3. Reuses the EXISTING `partner_payout_details`/`partner_payout_agreements`
--      tables (107/108) as-is — a business's bank account is one real bank
--      account regardless of which product sold the Gift/order that's
--      being paid out; no reason to ask for the same IBAN twice.

CREATE TABLE IF NOT EXISTS lg_payout_batches (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id         uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  status             text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  gross_cents        int         NOT NULL,
  commission_cents   int         NOT NULL DEFAULT 0,
  payable_cents      int         NOT NULL,
  period_from        timestamptz NOT NULL,
  period_to          timestamptz NOT NULL,
  reference          text,
  paid_at            timestamptz,
  created_by         uuid        REFERENCES admin_users(id),
  paid_by            uuid        REFERENCES admin_users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lg_payout_batches_partner ON lg_payout_batches(partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_payout_batches_status ON lg_payout_batches(status);

CREATE TABLE IF NOT EXISTS lg_payout_batch_gift_instances (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id           uuid        NOT NULL REFERENCES lg_payout_batches(id) ON DELETE CASCADE,
  gift_instance_id   uuid        NOT NULL REFERENCES gift_instances(id) ON DELETE RESTRICT,
  amount_cents       int         NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gift_instance_id) -- one gift_instance can belong to at most one batch — double-payout guard
);

CREATE INDEX IF NOT EXISTS idx_lg_payout_batch_gift_instances_batch ON lg_payout_batch_gift_instances(batch_id);

ALTER TABLE lg_payout_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_payout_batch_gift_instances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to lg_payout_batches"
  ON lg_payout_batches FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role full access to lg_payout_batch_gift_instances"
  ON lg_payout_batch_gift_instances FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Reuses the shared set_updated_at() function already defined by
-- 003_locations_deals.sql — not redefined here.
DROP TRIGGER IF EXISTS trg_lg_payout_batches_updated_at ON lg_payout_batches;
CREATE TRIGGER trg_lg_payout_batches_updated_at
  BEFORE UPDATE ON lg_payout_batches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
