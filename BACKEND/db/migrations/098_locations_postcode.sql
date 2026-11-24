-- Adds a postcode to locations so postcode-type central delivery areas
-- (099_central_delivery_areas.sql) can tell whether a location's own
-- address falls inside a given postcode list — the same role
-- locations.coordinates already plays for radius-type areas.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS postcode text;
