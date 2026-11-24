-- ============================================================
-- Migration: 146_location_profile_change_requests
--
-- Direct client request (2026-09-16): once a business is LIVE, changing an
-- "important" business detail (name/category/address/coordinates — the
-- same MATERIAL_LOCATION_FIELDS the pre-live onboarding lock already uses,
-- see business.onboarding.service.js) must go through admin approval
-- before it actually takes effect. The business keeps operating under its
-- OLD identity, fully live, while the change is pending/under review — it
-- is never blocked. Only once an admin approves does the new identity
-- replace the old one on the real `locations` row.
--
-- One row per "review cycle" for a location — a business editing material
-- fields again while a row is still `pending`/`changes_requested` updates
-- THAT row (merging into `proposed_fields`) rather than creating a second
-- one; a fresh row is only ever created once the prior one reached a
-- terminal state (`approved`/`rejected`). Enforced by the partial unique
-- index below, same pattern as `account_deletion_requests`/
-- `location_deletion_requests`'s own "only one active request" index.
-- ============================================================

CREATE TABLE IF NOT EXISTS location_profile_change_requests (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id      uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  partner_id       uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'changes_requested', 'approved', 'rejected')),
  -- Only the MATERIAL_LOCATION_FIELDS keys actually being changed, e.g.
  -- {"name": "Joe's Vape Shop", "category": "Retail"}.
  proposed_fields  jsonb       NOT NULL,
  -- The same keys' values as they stood on `locations` at the moment this
  -- row was first created (NOT re-captured on a later merge) — what the
  -- admin diffs "old vs new" against, and what stays live/shown to
  -- customers the whole time this row is pending/changes_requested.
  previous_fields  jsonb       NOT NULL,
  decision_note    text,
  resolved_by      uuid,
  resolved_at      timestamptz,
  -- Set once the business has acknowledged a TERMINAL outcome (approved or
  -- rejected) — the banner stops showing once this is set. `pending`/
  -- `changes_requested` rows are never dismissible (the business always
  -- sees those until resolved).
  dismissed_at     timestamptz,
  requested_at     timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_location_profile_change_requests_location
  ON location_profile_change_requests(location_id);

CREATE INDEX IF NOT EXISTS idx_location_profile_change_requests_status
  ON location_profile_change_requests(status);

-- Only one ACTIVE (pending or changes_requested) request per location at a
-- time — a second material edit while one is already active merges into
-- it instead (application-level logic in business.profile.service.js),
-- never races to insert a second row.
CREATE UNIQUE INDEX IF NOT EXISTS uq_location_profile_change_requests_active
  ON location_profile_change_requests(location_id)
  WHERE status IN ('pending', 'changes_requested');

ALTER TABLE location_profile_change_requests ENABLE ROW LEVEL SECURITY;
-- Service-role only, same posture as gift_reviews/gift_redemptions/
-- account_deletion_requests/location_deletion_requests — every real read/
-- write goes through supabaseAdmin in the backend, never a direct client
-- query, so no anon/authenticated policy is defined here.
