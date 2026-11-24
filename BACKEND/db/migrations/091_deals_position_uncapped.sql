-- Migration: 091_deals_position_uncapped.sql
-- Business OS Benefits no longer caps total benefits at 3 per location —
-- only concurrent ACTIVE benefits are capped at 3 (enforced in
-- business.deals.service.js's setManagementStatus/countActiveDeals, not
-- the database). Paused/ended/archived/draft rows must be able to keep
-- their position without blocking new creations, so the old "position
-- must be 1, 2, or 3" ceiling has to go.
--
-- Admin's own "Deals" tab (admin.deals.controller.js) keeps enforcing
-- position 1-3 at the application layer, unchanged — its physical 3-card
-- UI is unaffected by this. UNIQUE(location_id, position) is untouched,
-- so positions still can't collide within a location.
--
-- Confirmed safe for public/customer-facing reads: locations.service.js,
-- matching.service.js, claim.service.js, and scan.controller.js all treat
-- `position` purely as a display/sort tie-breaker, never as a count or
-- fixed slot index.

ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_position_check;
ALTER TABLE deals ADD CONSTRAINT deals_position_check CHECK (position > 0);
