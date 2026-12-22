-- Gebruik & Contact V2.6 + Usage Selection Addendum (client brief 18 Dec 2026, answers 22 Dec 2026).
--
-- 1. Per Gift: how customers get in touch before using it, per method. Only In de zaak (on_site) and Afhalen (pickup) carry a rule;
--    Bezorgen and Aan huis always use direct contact. Plus optional extra instructions, and a "provisional" marker for a draft that was
--    prefilled from the first Gift before the business confirmed its usual choices (must be reviewed before publishing).
-- 2. Per location: the business defaults for new Gifts (Zaakvoorkeuren), their state (unset / deferred / confirmed), the preferred
--    public contact channel, the one-time new-Gift shortcut dismissal, and the merchant declaration for the online booking / order link.
-- The customer's method choice in Mijn Gifts (addendum) is screen-local and is not stored.
-- Idempotent; safe to run twice.

ALTER TABLE gifts
  ADD COLUMN IF NOT EXISTS usage_contact jsonb,
  ADD COLUMN IF NOT EXISTS usage_instructions_nl text,
  ADD COLUMN IF NOT EXISTS usage_instructions_en text,
  ADD COLUMN IF NOT EXISTS usage_provisional boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN gifts.usage_contact IS 'V2.6: {"on_site":"none|recommended|required","pickup":"..."} for the selected on_site / pickup methods; NULL = not set (legacy Gift: derived from its saved terms)';
COMMENT ON COLUMN gifts.usage_provisional IS 'V2.6: prefilled from the first Gift before the business confirmed its defaults; must be reviewed before publishing';

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS usage_defaults jsonb,
  ADD COLUMN IF NOT EXISTS usage_defaults_status text NOT NULL DEFAULT 'unset',
  ADD COLUMN IF NOT EXISTS usage_defaults_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS usage_defaults_updated_by uuid,
  ADD COLUMN IF NOT EXISTS usage_contact_channel text,
  ADD COLUMN IF NOT EXISTS usage_shortcut_dismissed_at timestamptz,
  ADD COLUMN IF NOT EXISTS external_link_declared_at timestamptz,
  ADD COLUMN IF NOT EXISTS external_link_declared_by uuid,
  ADD COLUMN IF NOT EXISTS external_link_declared_for text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_usage_defaults_status_check') THEN
    ALTER TABLE locations ADD CONSTRAINT locations_usage_defaults_status_check CHECK (usage_defaults_status IN ('unset', 'deferred', 'confirmed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_usage_contact_channel_check') THEN
    ALTER TABLE locations ADD CONSTRAINT locations_usage_contact_channel_check CHECK (usage_contact_channel IS NULL OR usage_contact_channel IN ('phone', 'email'));
  END IF;
END $$;

COMMENT ON COLUMN locations.usage_defaults IS 'V2.6 Zaakvoorkeuren: {"methods":[...],"contact":{"on_site":"...","pickup":"..."},"instructions_nl":...,"instructions_en":...} copied into every new Gift';
COMMENT ON COLUMN locations.external_link_declared_for IS 'V2.6: fingerprint of book_link / order_link / instructions the declaration was given for; a change clears the approval';
