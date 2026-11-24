-- Migration: 093_location_discover_tags.sql
-- LC Home Discover — Filtering. Rolls up per-item dietary/allergen tags to
-- the location level and adds the other discovery dimensions the mockup's
-- filter bar needs (cuisine, place type, meal times), so "show me locations
-- with Halal options" is a single filterable query instead of a per-item
-- join at request time.

ALTER TABLE locations
  -- Free text, open vocabulary — partner/admin-settable directly, mirrors
  -- the existing customer_preferences.cuisine_names / offers.allergen_tags
  -- convention of not validating against a lookup table.
  ADD COLUMN IF NOT EXISTS cuisine_tags text[] NOT NULL DEFAULT '{}',

  -- Bounded vocabulary (see constants/discoverFilters.js PLACE_TYPES),
  -- enforced at the app layer rather than a Postgres ENUM/CHECK so adding
  -- a new place type doesn't require a migration. Partner/admin-settable.
  ADD COLUMN IF NOT EXISTS place_type text[] NOT NULL DEFAULT '{}',

  -- Bounded vocabulary (MEAL_TIMES: breakfast/brunch/lunch/dinner/drinks).
  -- Partner/admin-settable — not derived from opening_hours (unreliable
  -- heuristic; a venue's actual meal offering isn't implied by its hours).
  ADD COLUMN IF NOT EXISTS meal_times text[] NOT NULL DEFAULT '{}',

  -- SYSTEM-DERIVED ONLY. Recomputed by
  -- services/locations.tags.service.js#recomputeDietaryTags whenever this
  -- location's offers are created/updated/deleted (see business.offers.service.js).
  -- Never accept this field directly from a partner/admin PATCH body.
  ADD COLUMN IF NOT EXISTS dietary_tags text[] NOT NULL DEFAULT '{}';

-- GIN indexes so Postgrest's .overlaps() (the `&&` array-overlap operator)
-- filters don't full-scan `locations` as the discover filter bar combines
-- multiple of these per request.
CREATE INDEX IF NOT EXISTS idx_locations_cuisine_tags ON locations USING GIN (cuisine_tags);
CREATE INDEX IF NOT EXISTS idx_locations_place_type   ON locations USING GIN (place_type);
CREATE INDEX IF NOT EXISTS idx_locations_meal_times   ON locations USING GIN (meal_times);
CREATE INDEX IF NOT EXISTS idx_locations_dietary_tags ON locations USING GIN (dietary_tags);
