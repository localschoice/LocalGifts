-- ============================================================
-- Migration: 016_drop_legacy_referral_columns
-- Removes legacy referral counters from customers and the
-- referrals table now that all reward data lives in rewards.
-- ============================================================

-- ─── customers — drop dead counter columns ────────────────────────────────────

ALTER TABLE customers
  DROP COLUMN IF EXISTS total_referrals,
  DROP COLUMN IF EXISTS total_credit_cents,
  DROP COLUMN IF EXISTS total_credit_earned;

-- ─── referrals — drop entire table ───────────────────────────────────────────
-- Attribution is now tracked in rewards. The referrals table has been a no-op
-- since migration 015 (credit_cents always written as 0).

DROP TABLE IF EXISTS referrals;
