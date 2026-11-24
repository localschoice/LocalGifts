-- Migration: 045_claims_expired_status.sql
-- Adds 'expired' as a valid claim status for claims that were never
-- actioned by the vendor before midnight Amsterdam time.

ALTER TABLE claims
  DROP CONSTRAINT IF EXISTS claims_status_check;

ALTER TABLE claims
  ADD CONSTRAINT claims_status_check
  CHECK (status IN ('pending', 'accepted', 'rejected', 'expired'));
