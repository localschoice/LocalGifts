-- ============================================================
-- Migration: 175_lg_customer_preferences
-- UXUI pack §15 ("Profile") — "Voorkeuren / Preferences — Location,
-- interests & recommendations." Direct user request to build this for
-- real and actually use it (not just store it inert).
--
-- Deliberately a NEW, LG-specific table — NOT
-- `controllers/customer.preferences.controller.js`'s `customer_preferences`
-- (confirmed by reading its own doc comments: that's the LC platform's own
-- onboarding/discovery-preferences system — dietary modes, cuisine, area,
-- category — a different shape; a previous session already established
-- this "don't leak LC-specific concepts into LG" precedent for Settings'
-- own `lg_customer_settings` table, migration 134, and this follows the
-- same reasoning).
--
-- `preferred_city_id` — references `cities(id)` directly (the same
-- general-purpose table LG's own location queries already join against,
-- `city:cities(name)` — see lg.public.service.js's own
-- getHaarlemReferenceCoordinates doc comment). Nullable: "no preference
-- set" is a real, valid state (falls back to the existing default
-- behavior), not forced to always have a value.
--
-- `category_slugs` — one or more of the real GIFT_CATEGORY enum values
-- (constants/localgifts.js), the same taxonomy Discover's own category
-- chips already use. A plain text array, same shape
-- `customer_preferences.category_slugs` uses on the LC side for the
-- equivalent concept, but a genuinely separate column on a separate table.
-- ============================================================

CREATE TABLE IF NOT EXISTS lg_customer_preferences (
  customer_id      uuid        PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  preferred_city_id uuid       REFERENCES cities(id) ON DELETE SET NULL,
  category_slugs   text[]      NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION set_lg_customer_preferences_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lg_customer_preferences_updated_at ON lg_customer_preferences;
CREATE TRIGGER trg_lg_customer_preferences_updated_at
  BEFORE UPDATE ON lg_customer_preferences
  FOR EACH ROW EXECUTE FUNCTION set_lg_customer_preferences_updated_at();

ALTER TABLE lg_customer_preferences ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies — read/written only via the service_role
-- connection (requireCustomerAuth-gated controllers), same posture every
-- other LG customer-owned table in this schema already uses
-- (lg_customer_settings, migration 134, is the direct precedent).
