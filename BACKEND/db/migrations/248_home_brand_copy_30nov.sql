-- 248: Home "Help me choose" banner copy (client 30 Nov 2026, "Help me choose banner FINAL"). The LG CMS overrides the app
-- dictionaries, so the seeded rows for the banner heading and body change too. Only rows that still carry the old seeded text change
-- (an Admin edit is kept). Idempotent: a second run matches nothing. The other 30 Nov Home / brand page keys have no CMS row.
-- home.assistant_label is no longer shown (rows left as they are); home.help_me_choose (the CTA) is unchanged.
BEGIN;
UPDATE lg_cms_content SET value = 'Hulp nodig bij het kiezen?', updated_at = now()
WHERE key = 'home.assistant_title' AND locale = 'nl' AND value = 'Vind het perfecte cadeau';
UPDATE lg_cms_content SET value = 'Need help choosing a gift?', updated_at = now()
WHERE key = 'home.assistant_title' AND locale = 'en' AND value = 'Find the perfect gift';
UPDATE lg_cms_content SET value = 'Kies een gelegenheid en vertel waar de ander van houdt. Wij zoeken er lokale cadeaus bij.', updated_at = now()
WHERE key = 'home.assistant_body' AND locale = 'nl' AND value = 'Beantwoord een paar korte vragen en wij stellen cadeaus voor die passen.';
UPDATE lg_cms_content SET value = 'Pick an occasion and tell us what they like. We’ll suggest local gifts that fit.', updated_at = now()
WHERE key = 'home.assistant_body' AND locale = 'en' AND value = 'Answer a few simple questions and we’ll suggest gifts that fit.';
COMMIT;
