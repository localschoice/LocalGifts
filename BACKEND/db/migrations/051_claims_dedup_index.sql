-- Migration: 051_claims_dedup_index.sql
-- Enforces the benefit-already-used rule for the claim-creation flow:
-- a pass may only have one 'pending' or 'accepted' claim per deal at a time
-- (a 'rejected' or 'expired' claim frees the deal up for re-claiming).
--
-- No new table is needed — `claims` already records which pass claimed which
-- benefit and when. This migration adds:
--   1. A partial UNIQUE index so the rule holds even under concurrent
--      requests (the app-layer check alone has a race window).
--   2. A plain composite index for the app-layer existence check's read path.

CREATE UNIQUE INDEX IF NOT EXISTS uq_claims_active_pass_deal
  ON claims (pass_id, deal_id)
  WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS idx_claims_pass_id_deal_id
  ON claims (pass_id, deal_id, status);
