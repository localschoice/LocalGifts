-- ============================================================
-- Migration: 201_kvk_number_on_locations
-- Client message (LG_20, section 2 "Onboarding"): add a KVK number field within Business Details in main onboarding Step 1.
-- This explicitly supersedes the W05 pack's "no new KVK input" rule.
--
-- Stored on `locations`, not `partners`: Business Details is the location profile (PATCH /api/business/locations/:id/profile), the
-- material-field lock, the partner_onboarding_reviews snapshot and the Admin review page all work on the location row.
-- Nullable on purpose: existing and admin-created businesses have none. A self-registering business cannot submit for review without
-- one (business.onboarding.service.js:validateLocationForOnboarding). Not UNIQUE: one KVK registration can have several locations.
-- Safe to re-run. Apply BEFORE deploying the backend that selects this column.
-- ============================================================

ALTER TABLE locations ADD COLUMN IF NOT EXISTS kvk_number text;

ALTER TABLE locations DROP CONSTRAINT IF EXISTS locations_kvk_number_format;
ALTER TABLE locations ADD CONSTRAINT locations_kvk_number_format CHECK (kvk_number IS NULL OR kvk_number ~ '^[0-9]{8}$');

COMMENT ON COLUMN locations.kvk_number IS 'Dutch Chamber of Commerce (KVK) number, exactly 8 digits. Material field: reviewed by Admin, locked after approval.';
