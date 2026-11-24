-- ============================================================
-- Migration: 167_lg_card_payout_batching
-- Review-doc item 6 ("LG Card") — payout integration.
--
-- Structurally different from gift_instances payout batching
-- (lg_payout_batch_gift_instances, migration 159): a gift_instance always
-- belongs to exactly one location/partner, so batching tracks "how much of
-- THIS INSTANCE's cumulative redeemed total has been batched so far" (a
-- running remainder). An LG Card has no owning partner at all — a single
-- card can legitimately be redeemed at several DIFFERENT businesses (see
-- the real end-to-end test: one €25 card redeemed €10 at Business A and
-- €15 at Business B) — so "batch per card" makes no sense. Instead, each
-- `lg_card_redemptions` ROW (a single, atomic, already-complete redemption
-- event, always at exactly one location) is batched AT MOST ONCE —
-- UNIQUE(lg_card_redemption_id), no running-remainder math needed, unlike
-- the gift_instances table it sits alongside.
--
-- Shares `lg_payout_batches` (same batch header — one bank transfer per
-- partner can cover BOTH gift-instance money and card-redemption money)
-- rather than a parallel batch concept.
-- ============================================================

CREATE TABLE IF NOT EXISTS lg_payout_batch_card_redemptions (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id               uuid        NOT NULL REFERENCES lg_payout_batches(id) ON DELETE CASCADE,
  lg_card_redemption_id  uuid        NOT NULL REFERENCES lg_card_redemptions(id) ON DELETE RESTRICT,
  amount_cents           int         NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lg_card_redemption_id) -- a redemption EVENT is batched at most once, ever — not a running remainder
);

CREATE INDEX IF NOT EXISTS idx_lg_payout_batch_card_redemptions_batch ON lg_payout_batch_card_redemptions(batch_id);

ALTER TABLE lg_payout_batch_card_redemptions ENABLE ROW LEVEL SECURITY;
-- service_role only, no client policies — matches lg_payout_batch_gift_instances.
