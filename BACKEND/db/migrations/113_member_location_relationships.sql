-- Migration: 113_member_location_relationships.sql
-- Member x Location Rank + Engagement Engine (Module D) — see
-- docs/PLAN_client_5_priorities.md Module D and the client's
-- "LC - MLES (member x location _ engagement x status).pdf" brief.
--
-- NAMING NOTE: this "Rank" is a customer-loyalty rank per Member x Location
-- (New/Visited/Returned/Regular/Top Local), unrelated to the content-ranking
-- rankLocationDeals()/scoreMatch() in services/matching.service.js (which
-- deals to surface, based on stated preferences). Deliberately not named
-- rank.service.js / rankings to keep the two unambiguous — see
-- services/engagement.service.js.
--
-- Two migrations for readability: this one is the current-state config +
-- relationship table; 114_member_location_activity_and_history.sql adds the
-- append-only ingestion log and rank-change audit trail.

-- ── 1.1 Activity Window config ─────────────────────────────────────────────
-- Engagement's recency/frequency window (§4) must be configurable per
-- business/location type (a coffee shop's "regular" cadence isn't a
-- hairdresser's) rather than one universal threshold. locations.main_
-- category_id → main_categories (060_main_categories.sql,
-- 062_locations_main_category_fk.sql) already is that business-type axis —
-- no new taxonomy needed, just a default per category with a per-location
-- override.

ALTER TABLE main_categories
  ADD COLUMN IF NOT EXISTS default_activity_window_days int NOT NULL DEFAULT 30;

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS activity_window_days_override int; -- nullable, wins if set

-- Effective window for a location = activity_window_days_override
--   ?? main_categories.default_activity_window_days ?? 30 (app-layer fallback).
-- Both fields are admin-only config — never included in public location/
-- main-category response shapes (see §6 of the brief).

-- ── 1.2 member_location_relationships ──────────────────────────────────────
-- The current-state row per Member x Location. Created lazily on a member's
-- first valid activity at a location (see engagement.service.js#
-- recordValidActivity) — never pre-created for every pair. Absence of a row
-- implicitly means rank='new'/engagement='low' — the defaults below only
-- matter for the moment a row is first inserted.

CREATE TABLE IF NOT EXISTS member_location_relationships (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id           uuid        NOT NULL,  -- profiles.id, no FK (matches carts/orders convention)
  location_id           uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,

  rank                  text        NOT NULL DEFAULT 'new'
                          CHECK (rank IN ('new', 'visited', 'returned', 'regular', 'top_local')),
  rank_updated_at        timestamptz NOT NULL DEFAULT now(),

  engagement            text        NOT NULL DEFAULT 'low'
                          CHECK (engagement IN ('low', 'mid', 'high')),
  engagement_updated_at  timestamptz NOT NULL DEFAULT now(),

  first_valid_activity_at timestamptz,
  last_valid_activity_at  timestamptz,
  valid_activity_count    int        NOT NULL DEFAULT 0,

  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, location_id)
);

CREATE INDEX IF NOT EXISTS idx_mlr_customer_id ON member_location_relationships (customer_id);
CREATE INDEX IF NOT EXISTS idx_mlr_location_id ON member_location_relationships (location_id);
CREATE INDEX IF NOT EXISTS idx_mlr_rank        ON member_location_relationships (rank);
CREATE INDEX IF NOT EXISTS idx_mlr_engagement  ON member_location_relationships (engagement);

ALTER TABLE member_location_relationships ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role full access to member_location_relationships"
  ON member_location_relationships FOR ALL USING (auth.role() = 'service_role');
