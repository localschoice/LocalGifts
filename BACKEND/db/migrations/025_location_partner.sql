-- ============================================================
-- Migration: 025_location_partner
-- Links a location to the partner (vendor) that operates it.
-- One partner can operate many locations; a location belongs to
-- at most one partner. ON DELETE SET NULL so removing a partner
-- leaves the location intact (just unlinked).
--
-- Idempotent: safe to re-run.
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS partner_id uuid REFERENCES partners(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_locations_partner_id ON locations(partner_id);
