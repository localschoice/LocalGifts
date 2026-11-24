-- ============================================================
-- Migration: 151_gift_review_escalation
--
-- Pre-launch 50-point check #8 ("Later Gifts") fix. The checklist asks
-- for later Gifts to get Gift-only review UNLESS Business verification
-- expires or Business information materially changes — neither condition
-- existed anywhere: `phone_verified`/`in_person_verified` had no
-- timestamp at all (so "expires" was structurally impossible to check),
-- and the Gift-only review gate (`checkGiftReviewGate`,
-- business.lg.service.js) had zero awareness of
-- `location_profile_change_requests`.
--
-- Design decision (disclosed, not silently assumed): rather than invent a
-- second, heavier review TYPE/workflow — which the checklist's own stated
-- purpose explicitly warns against ("maintain quality WITHOUT
-- unnecessarily repeating full Business onboarding") — a later Gift still
-- always gets exactly one `gift_review_requests` row, gating publish the
-- same way it already did. What changes is that row now carries an
-- `escalation_reason` when either condition is true, so the SAME admin
-- queue/detail surfaces "this isn't a routine Gift check — also verify
-- the business" instead of silently treating it as routine. No second
-- workflow, no re-run of the onboarding state machine — just an honest
-- flag on the review that already exists.
--
-- `verification_verified_at` — set by `updatePartnerVerification`
-- whenever `phone_verified` or `in_person_verified` transitions to true.
-- Expiry window is a deliberate, disclosed 12-month call (mirrors this
-- project's own existing yearly LG subscription cadence — no other
-- precedent exists in this codebase to anchor it to) — see
-- `VERIFICATION_VALIDITY_MONTHS` in business.lg.service.js.
-- ============================================================

ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS verification_verified_at timestamptz;

ALTER TABLE gift_review_requests
  ADD COLUMN IF NOT EXISTS escalation_reason text
    CHECK (escalation_reason IN ('verification_expired', 'material_change_pending'));

CREATE INDEX IF NOT EXISTS idx_gift_review_requests_escalation
  ON gift_review_requests (escalation_reason)
  WHERE escalation_reason IS NOT NULL;
