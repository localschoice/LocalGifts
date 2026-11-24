-- Migration: 160_partners_locale
--
-- Client doc "LG - Review" point 4, "Main language must control the
-- complete account experience". A business account had NO account-level
-- locale column anywhere — `partners` never had one, and the only existing
-- per-business locale value (`lg_notification_preferences.locale`) was
-- explicitly built as an EMAIL-only preference (see its own migration
-- 126's doc comment: "no business/partner-level locale column exists
-- anywhere in this codebase today"), Owner-only, invisible to Admin, and
-- never wired to the dashboard's own UI text.
--
-- This becomes the ONE real account-level primary-language field for a
-- business, mirroring `profiles.locale` (customer) exactly in shape —
-- same default/check, same "one authoritative value" role. Existing
-- `lg_notification_preferences.locale` is NOT dropped (other columns on
-- that table remain genuinely email-preference-scoped, e.g. digest
-- frequency, and removing it would be a wider, riskier change than this
-- fix needs) — but going forward, `partners.locale` is the single source
-- of truth the business dashboard UI, Settings, Admin, and (via a
-- resolveRecipient fallback) outbound email all read from.
ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('nl', 'en'));

COMMENT ON COLUMN partners.locale IS 'Account-level primary language (nl/en) — drives the business dashboard UI, all outbound business-facing correspondence, and Settings. Set at registration, changeable later in Settings or by Admin.';
