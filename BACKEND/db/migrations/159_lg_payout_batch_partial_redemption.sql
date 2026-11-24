-- Migration: 159_lg_payout_batch_partial_redemption
--
-- Critical Blocker #1 follow-up, direct client correction (2026-09-29):
-- "All so far redeemed amount must be payable, not only fully redeemed" /
-- "Consumed at venue must equal amount payable". The original
-- 157_lg_payouts.sql design (project-owner decision, 2026-09-23) only
-- treated a gift_instance as payable once its ENTIRE balance was redeemed
-- (status='redeemed'), and its UNIQUE(gift_instance_id) constraint baked
-- that assumption into the schema — "at most one batch, ever" per
-- instance. That's now wrong: a Value gift can be redeemed across several
-- separate visits, and each already-consumed slice is money the business
-- has genuinely earned and is owed for now, not once the whole balance is
-- eventually drained (which may never happen before expiry).
--
-- Relaxed to (batch_id, gift_instance_id): a gift_instance can now appear
-- in more than one batch over its lifetime — one entry per newly-redeemed
-- increment since its last batch (services/lg.payout.service.js:
-- getQualifyingGiftInstancesForPartner computes that remainder) — but can
-- still never appear twice within the SAME batch.
ALTER TABLE lg_payout_batch_gift_instances
  DROP CONSTRAINT IF EXISTS lg_payout_batch_gift_instances_gift_instance_id_key;

ALTER TABLE lg_payout_batch_gift_instances
  ADD CONSTRAINT lg_payout_batch_gift_instances_batch_instance_key UNIQUE (batch_id, gift_instance_id);
