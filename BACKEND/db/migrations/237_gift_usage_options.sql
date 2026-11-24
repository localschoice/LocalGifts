-- 237_gift_usage_options.sql
--
-- Client correction #34 / #40 (24 Nov 2026, original Task 08 brief): "Waar te gebruiken?" per Gift. Four usage options, the same four as the
-- Business Preferences "Uitvoering" group (give3_options kind 'service', migration 235):
--   on_site   In de zaak / At the business
--   pickup    Afhalen / Pickup              (a usage option only: no ordering or reservation feature)
--   delivery  Bezorgen / Delivery           (separate from at_home)
--   at_home   Aan huis / At the customer's location
-- Business Preferences decide which options a business may offer; the business ticks per Gift which ones apply (Gift Maker step 2); only the
-- ticked options are shown on the consumer Gift page. NULL = not set yet (the Gift page then falls back to the business-wide setting).
-- The server checks the choice against the business's own preferences (services/business.lg.service.js).
--
-- Safe to re-run. Apply BEFORE deploying the backend that writes the column.

ALTER TABLE gifts ADD COLUMN IF NOT EXISTS usage_options text[];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gifts_usage_options_check') THEN
    ALTER TABLE gifts ADD CONSTRAINT gifts_usage_options_check
      CHECK (usage_options IS NULL OR usage_options <@ ARRAY['on_site', 'pickup', 'delivery', 'at_home']::text[]);
  END IF;
END $$;

COMMENT ON COLUMN gifts.usage_options IS 'Waar te gebruiken? per Gift: subset of on_site | pickup | delivery | at_home, within the business''s own preferences. NULL = not set.';
