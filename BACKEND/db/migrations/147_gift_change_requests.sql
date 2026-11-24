-- ============================================================
-- Migration: 147_gift_change_requests
--
-- Pre-launch QA gap (point 7, "Material changes after approval"): once a
-- Gift is LIVE (its business's onboarding_status is 'live' AND the Gift
-- itself is `published`), migration 146's own material-change review gate
-- covers the BUSINESS/location half (name/category/address/coordinates —
-- location_profile_change_requests) but was never extended to the Gift
-- half — a live, already-approved, already-purchasable Gift's price,
-- value, category, or terms could be edited and the live `gifts` row
-- changed IMMEDIATELY, with zero review, silently replacing what an admin
-- actually approved. This table is the Gift-side counterpart, same shape
-- and same reasoning as 146 (see locationProfileChange.service.js's own
-- header comment) — a business is never blocked, it keeps selling the
-- Gift under its OLD approved terms while a material change sits pending;
-- only an admin APPROVE writes `proposed_fields` onto the real `gifts`
-- row.
-- ============================================================

CREATE TABLE IF NOT EXISTS gift_change_requests (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id          uuid        NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  partner_id       uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'changes_requested', 'approved', 'rejected')),
  -- Only the MATERIAL_GIFT_FIELDS keys actually being changed, e.g.
  -- {"price_cents": 999, "value_cents": 999}.
  proposed_fields  jsonb       NOT NULL,
  -- The same keys' values as they stood on `gifts` at the moment this row
  -- was first created (NOT re-captured on a later merge) — what stays
  -- live/sold to customers the whole time this row is pending/
  -- changes_requested.
  previous_fields  jsonb       NOT NULL,
  decision_note    text,
  resolved_by      uuid,
  resolved_at      timestamptz,
  -- Same "acknowledge a terminal outcome" semantics as
  -- location_profile_change_requests.dismissed_at.
  dismissed_at     timestamptz,
  requested_at     timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gift_change_requests_gift
  ON gift_change_requests(gift_id);

CREATE INDEX IF NOT EXISTS idx_gift_change_requests_status
  ON gift_change_requests(status);

-- Only one ACTIVE (pending or changes_requested) request per Gift at a
-- time — same pattern as 146's own uq_location_profile_change_requests_active.
CREATE UNIQUE INDEX IF NOT EXISTS uq_gift_change_requests_active
  ON gift_change_requests(gift_id)
  WHERE status IN ('pending', 'changes_requested');

ALTER TABLE gift_change_requests ENABLE ROW LEVEL SECURITY;
-- Service-role only, same posture as location_profile_change_requests —
-- every real read/write goes through supabaseAdmin in the backend, never
-- a direct client query, so no anon/authenticated policy is defined here.
