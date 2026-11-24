-- Migration: 094_customer_preferences_expansion.sql
-- LC Home Discover — Filtering. Expands customer_preferences (Settings →
-- Preferences / "My Preferences") with the fields the mockup adds beyond
-- the existing area/city/category/cuisine/notification preferences.

ALTER TABLE public.customer_preferences
  -- Per-tag dietary/allergen apply-mode, e.g.
  -- [{ "tag": "halal", "mode": "apply_for_you" }, { "tag": "peanuts", "mode": "always_apply" }].
  -- jsonb (not a typed column) is the deliberate exception here — it's a
  -- list of (tag, mode) pairs with no clean typed-column equivalent short
  -- of a child table; `mode` is validated at the app layer against
  -- constants/discoverFilters.js DIETARY_MODES.
  ADD COLUMN IF NOT EXISTS dietary_preferences jsonb NOT NULL DEFAULT '[]'::jsonb,

  ADD COLUMN IF NOT EXISTS distance_preference_km numeric,

  ADD COLUMN IF NOT EXISTS fulfilment_preference text
    CHECK (fulfilment_preference IS NULL OR fulfilment_preference IN ('delivery', 'pickup', 'no_preference')),

  ADD COLUMN IF NOT EXISTS table_reservation_preference text
    CHECK (table_reservation_preference IS NULL OR table_reservation_preference IN
      ('required', 'preferred', 'not_needed', 'no_preference'));
