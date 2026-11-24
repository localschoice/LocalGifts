-- 234: Christmas occasion page banner (client handoff 20 Nov 2026, section 02). The supplied text-free banner photo
-- (/give-home/banner-kerst.jpg, shipped with the app) with the text as real UI, in the wording of the client's current screen (NL) and
-- translated mockup (EN). Only changes the kerst row, and only while it still holds the 18 Nov seed values; an Admin edit is kept.
BEGIN;
UPDATE give_occasion_pages
SET banner_image_url = '/give-home/banner-kerst.jpg', updated_at = now()
WHERE key = 'kerst' AND banner_image_url IS NULL;
UPDATE give_occasion_pages
SET banner_text_nl = 'Verras iemand met een bijzonder cadeau voor kerst.',
    banner_text_en = 'Surprise someone with a special gift for Christmas.',
    title_en = 'Christmas Gifts',
    updated_at = now()
WHERE key = 'kerst' AND banner_text_nl = 'Geef dit jaar iets lokaals onder de kerstboom.';
COMMIT;
