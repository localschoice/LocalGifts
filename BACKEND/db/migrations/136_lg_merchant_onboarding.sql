-- ============================================================
-- Migration: 136_lg_merchant_onboarding
-- Project:   LocalGifts — Phase 8, Merchant Self-Registration & Verification
--
-- Introduces the FULL Phase 8 schema in one migration (TASK 35's own
-- brief: "even though TASK 36-38 are separate tasks, the schema is
-- introduced once, here, so it never drifts between tasks").
--
-- `partners.onboarding_status DEFAULT 'live'` is deliberate, not a
-- placeholder: every existing admin-invited partner is already fully
-- operational today and must not suddenly be gated behind a new
-- onboarding screen. Only a NEW row inserted by TASK 35's own
-- self-registration endpoint is ever created with 'draft'.
--
-- `gift_review_requests` is TASK 37's table (per-Gift review queue for
-- every Gift published after the onboarding one) — not used by anything
-- built in TASK 35, included here purely so the schema exists once.
-- Modeled directly on `location_deletion_requests`
-- (096_business_settings_and_location_deletion.sql), this project's own
-- closest existing pending/approved/rejected precedent — but WITH real FK
-- constraints (unlike that older table's app-layer-only referential
-- integrity), matching the newer LocalGifts-era tables' own convention
-- (117_localgifts_core.sql, 128_lg_checkout_intents.sql).
-- ============================================================

ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS onboarding_status text NOT NULL DEFAULT 'live'
    CHECK (onboarding_status IN ('draft','in_review','changes_required','approved_awaiting_payment','rejected','live')),
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS in_person_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verification_note text,
  ADD COLUMN IF NOT EXISTS changes_requested_note text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES admin_users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS onboarding_gift_id uuid REFERENCES gifts(id);

CREATE TABLE IF NOT EXISTS gift_review_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id uuid NOT NULL REFERENCES gifts(id),
  partner_id uuid NOT NULL REFERENCES partners(id),
  location_id uuid NOT NULL REFERENCES locations(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note text,
  resolved_by uuid REFERENCES admin_users(id),
  resolved_at timestamptz,
  requested_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_review_requests_gift_id ON gift_review_requests (gift_id);
CREATE INDEX IF NOT EXISTS idx_gift_review_requests_partner_id ON gift_review_requests (partner_id);
CREATE INDEX IF NOT EXISTS idx_gift_review_requests_status ON gift_review_requests (status, requested_at DESC);

ALTER TABLE gift_review_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to gift_review_requests"
  ON gift_review_requests FOR ALL
  USING (auth.role() = 'service_role');
