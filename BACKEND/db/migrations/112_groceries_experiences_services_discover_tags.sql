-- Migration: 112_groceries_experiences_services_discover_tags.sql
-- Adaptive Filters — adds the Groceries/Experiences/Services discover
-- dimensions requested for the Filters sheet, following the exact
-- convention 093_location_discover_tags.sql established for Eat & Drink
-- (cuisine_tags/place_type/meal_times/dietary_tags): bounded vocabularies
-- are text[] validated at the app layer (constants/discoverFilters.js),
-- not a Postgres ENUM/CHECK, so adding a new option never needs a
-- migration; free-text tags are unvalidated text[]. All partner/admin-
-- settable directly unless noted otherwise.
--
-- Booking method (Experiences) / availability (Services) / price are
-- deliberately NOT added here — there is no real slot/booking or
-- comparable-price data behind them (see the Adaptive Filters backend
-- brief); adding a column would misrepresent them as backed by real data.

ALTER TABLE locations
  -- Groceries. Bounded vocabulary (STORE_TYPES: supermarket/butcher/
  -- bakery/deli/farm_shop/specialty).
  ADD COLUMN IF NOT EXISTS store_type text[] NOT NULL DEFAULT '{}',

  -- Groceries. Free text, open vocabulary — mirrors the cuisine_tags/
  -- allergen_tags convention of not validating against a lookup table.
  ADD COLUMN IF NOT EXISTS product_tags text[] NOT NULL DEFAULT '{}',

  -- Cross-category amenities (FEATURES). Not gated to Groceries even
  -- though that's the category the brief scoped it to — terrace/parking/
  -- wheelchair access apply just as well to Eat & Drink or Services.
  ADD COLUMN IF NOT EXISTS features text[] NOT NULL DEFAULT '{}',

  -- Experiences. Bounded vocabulary (EXPERIENCE_TYPES).
  ADD COLUMN IF NOT EXISTS experience_type text[] NOT NULL DEFAULT '{}',

  -- Experiences. Bounded vocabulary (SUITABLE_FOR).
  ADD COLUMN IF NOT EXISTS suitable_for text[] NOT NULL DEFAULT '{}',

  -- Experiences. Bounded vocabulary (INDOOR_OUTDOOR: indoor/outdoor) — a
  -- venue offering both just carries both tags rather than a third 'both'
  -- enum value, consistent with every other array-overlap dimension here.
  ADD COLUMN IF NOT EXISTS indoor_outdoor text[] NOT NULL DEFAULT '{}',

  -- Services. Bounded vocabulary (SERVICE_LOCATION: at_business/at_home) —
  -- same both-is-just-two-tags reasoning as indoor_outdoor.
  ADD COLUMN IF NOT EXISTS service_location text[] NOT NULL DEFAULT '{}';

-- GIN indexes so Postgrest's .overlaps() (`&&`) filters don't full-scan
-- `locations` as the discover filter bar combines multiple dimensions.
CREATE INDEX IF NOT EXISTS idx_locations_store_type      ON locations USING GIN (store_type);
CREATE INDEX IF NOT EXISTS idx_locations_product_tags    ON locations USING GIN (product_tags);
CREATE INDEX IF NOT EXISTS idx_locations_features        ON locations USING GIN (features);
CREATE INDEX IF NOT EXISTS idx_locations_experience_type ON locations USING GIN (experience_type);
CREATE INDEX IF NOT EXISTS idx_locations_suitable_for    ON locations USING GIN (suitable_for);
CREATE INDEX IF NOT EXISTS idx_locations_indoor_outdoor  ON locations USING GIN (indoor_outdoor);
CREATE INDEX IF NOT EXISTS idx_locations_service_location ON locations USING GIN (service_location);
