-- ============================================================
-- Migration: 013_drop_unused_referral_columns
-- Drops two columns that were part of the original customer-based
-- referral design, superseded by the pass-based referral system.
--
-- referred_by_customer_id on passes  → replaced by referred_by_pass_id
-- referral_code on customers         → replaced by passes.pass_id as referral code
-- ============================================================

ALTER TABLE passes
  DROP COLUMN IF EXISTS referred_by_customer_id;

ALTER TABLE customers
  DROP COLUMN IF EXISTS referral_code;
