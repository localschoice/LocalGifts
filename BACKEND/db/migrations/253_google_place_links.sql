-- ============================================================
-- Migration: 253_google_place_links
-- Google listing links (client answer 4, 30 Nov 2026): "Link automatically, provided the business name, address and other relevant details
-- sufficiently match. If uncertain, do not link. Admin must be able to approve or reject connections. Rejected connections must not be
-- automatically recreated."
--
-- One row per (location, Google Place ID) that was ever linked, suggested or decided:
--   status   auto      linked automatically (name AND address / distance matched); used on the Store Page
--            approved  linked or confirmed by Admin; used on the Store Page
--            pending   uncertain match (only the name or only the address matched): NOT used, waits for Admin
--            rejected  Admin: wrong listing; never used and never linked automatically again for this location
--            unlinked  Admin removed the link (or replaced it); never linked automatically again for this location
--   source   auto (found by the automatic search) | business (picked by the business at registration) | admin (picked by Admin)
-- At most one auto / approved row per location. locations.google_place_id stays as it is and mirrors the Admin-approved link.
-- distance_m / match_* are the evidence of the match. google_name / google_address stay NULL (Google's terms: only the Place ID is stored;
-- Admin views read name and address live). Migration 256 clears any value written before that rule.
-- Nothing existing is changed: a location that already has locations.google_place_id gets its row the first time its Store Page is opened
-- (checked with the same matching rule; a listing that does not clearly match becomes 'pending' instead of being shown).
-- Safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS location_google_links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id    uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  place_id       text NOT NULL,
  status         text NOT NULL,
  source         text NOT NULL DEFAULT 'auto',
  google_name    text,
  google_address text,
  distance_m     integer,
  match_score    numeric(4, 3),
  match_reason   text,
  decided_by     uuid,
  decided_at     timestamptz,
  decision_note  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT location_google_links_status_check CHECK (status IN ('auto', 'approved', 'pending', 'rejected', 'unlinked')),
  CONSTRAINT location_google_links_source_check CHECK (source IN ('auto', 'business', 'admin')),
  CONSTRAINT location_google_links_place_unique UNIQUE (location_id, place_id)
);

COMMENT ON TABLE location_google_links IS 'Google listing links per location (migration 253): automatic, Admin-approved, pending, rejected or unlinked. Rejected / unlinked Place IDs are never linked automatically again.';

-- one live link per location
CREATE UNIQUE INDEX IF NOT EXISTS uq_location_google_links_active ON location_google_links (location_id) WHERE status IN ('auto', 'approved');
CREATE INDEX IF NOT EXISTS idx_location_google_links_status ON location_google_links (status, updated_at DESC);

ALTER TABLE location_google_links ENABLE ROW LEVEL SECURITY;
