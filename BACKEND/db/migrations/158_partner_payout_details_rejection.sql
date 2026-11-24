-- ============================================================
-- Migration: 158_partner_payout_details_rejection
--
-- Critical Blocker #2 ("Bank/payout details are missing from Business
-- Onboarding") — real admin action needed once payout is asked for AFTER
-- Business+Gift approval (the client's own confirmed required order):
-- admin must be able to reject submitted payout details (e.g. an IBAN/name
-- mismatch) with a note the business can see, not just silently leave them
-- "pending_review" forever. The admin UI already had dead 'rejected'
-- styling with no real value ever producing it (confirmed by grep before
-- this migration) — this makes it real.
--
-- `admin_note` mirrors `partners.changes_requested_note`'s own pattern
-- (one free-text field, cleared on the business's next real submission —
-- see payout.service.js#upsertPayoutDetails) rather than a new structured-
-- feedback mechanism.
-- ============================================================

ALTER TABLE partner_payout_details
  DROP CONSTRAINT IF EXISTS partner_payout_details_verification_status_check;

ALTER TABLE partner_payout_details
  ADD CONSTRAINT partner_payout_details_verification_status_check
  CHECK (verification_status IN ('pending_review', 'verified', 'rejected'));

ALTER TABLE partner_payout_details
  ADD COLUMN IF NOT EXISTS admin_note text;
