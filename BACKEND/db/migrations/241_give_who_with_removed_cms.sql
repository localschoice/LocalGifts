-- 241: Give Step 2 "Met wie?" removed from the consumer interface (client 26 Nov 2026). The optional row's subtitle no longer names it.
-- The LG CMS overrides the app dictionaries, so the seeded rows change too. Only rows that still carry the old seeded text change.
-- Idempotent: a second run matches nothing. Gift / Admin "who" options (give3_options kind 'who') are untouched.
BEGIN;
UPDATE lg_cms_content SET value = 'Aanbod, locatie & kenmerken · Optioneel', updated_at = now()
WHERE key = 'give1.c02.more_sub' AND locale = 'nl' AND value = 'Voor wie, aanbod, locatie & kenmerken · Optioneel';
UPDATE lg_cms_content SET value = 'Offer, location & features · Optional', updated_at = now()
WHERE key = 'give1.c02.more_sub' AND locale = 'en' AND value = 'Who with, offer, location & features · Optional';
COMMIT;
