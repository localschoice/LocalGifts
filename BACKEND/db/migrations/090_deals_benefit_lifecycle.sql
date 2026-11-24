-- Migration: 090_deals_benefit_lifecycle.sql
-- Adds the "Benefit" lifecycle fields needed by the Business OS Benefits page
-- (admin/src/app/business/benefits) — a partner-facing view of the same
-- `deals` rows already managed from admin/locations/[id]'s "Deals" tab.
--
-- funding_source            — who pays for the benefit: the location itself,
--                              or Locals Choice (LC-funded promo).
-- management_status         — lifecycle for the benefit's own configuration,
--                              independent of the existing `active` flag:
--                                draft → planned → active → paused → ended → archived
--                              `active` boolean is kept in sync by the
--                              service layer (true iff management_status = 'active')
--                              so existing public-facing queries that filter
--                              on `active` keep working unmodified.
-- order_application_status  — lifecycle for how the benefit applies to an LC
--                              Order: available → selected → applied → released.
--                              Not yet automated from the order flow; defaults
--                              to 'available' and is currently informational.
-- usage_limit_count         — optional total-uses cap across all passes
--                              (distinct from usage_limit_type, which caps
--                              *per pass*). NULL = uncapped.

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS funding_source text
    CHECK (funding_source IN ('location_funded', 'lc_funded'))
    DEFAULT 'location_funded',
  ADD COLUMN IF NOT EXISTS management_status text
    CHECK (management_status IN ('draft', 'planned', 'active', 'paused', 'ended', 'archived'))
    DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS order_application_status text
    CHECK (order_application_status IN ('available', 'selected', 'applied', 'released'))
    DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS usage_limit_count integer;

-- Backfill existing rows from the current `active` boolean so nothing already
-- live in admin silently disappears from the new "Active" tab. Only rows still
-- at the column default ('draft') are touched, so re-running this migration
-- (or applying it after manual data fixes) is safe.
UPDATE deals SET management_status = CASE WHEN active THEN 'active' ELSE 'paused' END
  WHERE management_status = 'draft';

CREATE INDEX IF NOT EXISTS idx_deals_management_status ON deals (location_id, management_status);
