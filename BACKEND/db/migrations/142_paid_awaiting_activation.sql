-- ============================================================
-- Migration: 142_paid_awaiting_activation
-- Onboarding State Machine Rework (Tracks 03 + 04, TASK 1) — see
-- docs/LG_USER_APP_ARCHIVE.md's Phase 8 section + CURRENT_TASK_PROMPT.md
-- for the full brief this implements.
--
-- 1. Extends partners.onboarding_status with a new 'paid_awaiting_activation'
--    value, sitting between 'approved_awaiting_payment' and 'live'. Payment
--    now lands a business here (services/lg.subscription.webhook.service.js:
--    activateSubscription), and only a separate, manual admin
--    "Confirm Go Live" action (services/admin.partners.service.js:
--    confirmGoLive) moves it on to 'live'. Pure enum extension — every
--    existing row/the column default ('live') is unaffected, same
--    backfill-safe pattern migration 136 itself used.
--
-- 2. New table `partner_onboarding_reviews` — one immutable-in-practice row
--    per submission/resubmission (the business/location/Gift data AS IT
--    STOOD at that submission), giving Confirm Go Live's
--    `approvedRevisionMatchesCurrentData` guard something real to diff
--    against, and giving the future admin Review Detail UI (track 04) a
--    real history instead of only ever seeing the partner row's current
--    (mutable) state.
--
--    `review_target` supports both 'business_and_first_gift' (this task's
--    only populated case — services/business.onboarding.service.js:
--    submitForReview) and 'gift_only' (TASK 37's existing
--    `gift_review_requests` table stays the actual mechanism for that case;
--    this column exists so the future admin UI can present both kinds of
--    review through one coherent enum, NOT to migrate gift_review_requests
--    data into this table).
--
--    Revision numbering: plain max(revision)+1 per partner, computed in
--    application code (services/business.onboarding.service.js:
--    submitForReview), not a DB sequence/trigger — consistent with this
--    codebase's existing style elsewhere (e.g. gift sort_order) of doing
--    this kind of small sequencing in the service layer rather than adding
--    DB machinery for it. The UNIQUE(partner_id, revision) constraint below
--    is the real safety net: a race that computed the same "next revision"
--    twice fails loudly on insert rather than silently overwriting history.
-- ============================================================

ALTER TABLE partners
  DROP CONSTRAINT IF EXISTS partners_onboarding_status_check;

ALTER TABLE partners
  ADD CONSTRAINT partners_onboarding_status_check
    CHECK (onboarding_status IN (
      'draft',
      'in_review',
      'changes_required',
      'approved_awaiting_payment',
      'paid_awaiting_activation',
      'rejected',
      'live'
    ));

CREATE TABLE IF NOT EXISTS partner_onboarding_reviews (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id    uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  revision      int  NOT NULL,
  review_target text NOT NULL CHECK (review_target IN ('business_and_first_gift', 'gift_only')),
  snapshot      jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'in_review'
                  CHECK (status IN ('in_review', 'changes_required', 'rejected', 'approved')),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  resolved_by   uuid REFERENCES admin_users(id),
  resolved_at   timestamptz,
  note          text,
  UNIQUE (partner_id, revision)
);

CREATE INDEX IF NOT EXISTS idx_partner_onboarding_reviews_partner_revision
  ON partner_onboarding_reviews (partner_id, revision DESC);

ALTER TABLE partner_onboarding_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to partner_onboarding_reviews"
  ON partner_onboarding_reviews FOR ALL
  USING (auth.role() = 'service_role');

-- ─── Confirm Go Live — atomic activation (TASK 1, guard #2/final commit) ───
-- Mirrors migration 141's admin_set_gift_give_category() precedent: a
-- plpgsql function body runs inside the single implicit transaction its one
-- RPC call represents, so all four writes below commit together or none do
-- — the real gap in the pre-rework activateSubscription() (separate
-- sequential Supabase calls, no transaction) that this task's brief calls
-- out explicitly. All nine activationGuards are evaluated in JS
-- (services/admin.partners.service.js:confirmGoLive) BEFORE this function is
-- ever called — this function performs the write only, trusting its caller,
-- same division of responsibility 141's own function has (the taxonomy-group
-- trigger still double-checks category_id there; here, the guards are the
-- only check, since there's no equivalent DB constraint to lean on for
-- "is this partner really eligible to go live").
CREATE OR REPLACE FUNCTION confirm_partner_go_live(p_partner_id uuid, p_gift_id uuid)
RETURNS void AS $$
BEGIN
  UPDATE partners SET onboarding_status = 'live' WHERE id = p_partner_id;

  UPDATE gifts SET status = 'published' WHERE id = p_gift_id;

  UPDATE locations
    SET active = true
    WHERE id = (SELECT location_id FROM gifts WHERE id = p_gift_id);

  INSERT INTO business_capabilities (partner_id, capability, enabled)
    VALUES (p_partner_id, 'gifts', true)
    ON CONFLICT (partner_id, capability) DO UPDATE SET enabled = true;
END;
$$ LANGUAGE plpgsql;
