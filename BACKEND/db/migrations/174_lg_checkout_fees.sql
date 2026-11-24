-- ============================================================
-- Migration: 174_lg_checkout_fees
-- UXUI pack §9/§11 ("Personalisation"/"Checkout") — a flat platform
-- service fee on every checkout, plus an optional fee when a video
-- message is attached. Both are platform-only revenue (project owner
-- decision, 2026-10-08): the business's own payout/revenue stays exactly
-- the Gift's price (gift_instances.price_paid_cents, unaffected by this
-- migration) — these two fees only ever widen what `amount_cents`
-- represents (the TOTAL actually charged via Mollie), never what the
-- business is owed.
--
-- Snapshotted on the intent (same reasoning as amount_cents itself: never
-- re-derive a historical purchase's fee from today's constant, which may
-- have since changed) rather than only read live from
-- constants/localgifts.js at charge time.
-- ============================================================

ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS service_fee_cents int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_fee_cents   int NOT NULL DEFAULT 0;
