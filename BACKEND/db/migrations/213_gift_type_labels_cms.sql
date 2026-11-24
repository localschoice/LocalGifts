-- 213: Gift type names in the LG CMS. Final names (client answers doc, confirmed 12 Nov 2026): Value = Zelf kiezen / Your Choice,
-- Offer = Verrassing / Surprise. They replace every earlier name (Tegoed, Waarde, Aanbieding, Cadeautegoed, Gift Credit, Vrije keuze).
-- lg_cms_content overrides the static dictionaries, so the names only show once these rows change. Updates ONLY these keys x 2 locales
-- (a full seed-lg-cms.js re-run would also overwrite every other Admin edit). Values are copied from local-gifts/src/lib/i18n/{nl,en}.js.
-- Data only, no schema change. Safe to re-run.
BEGIN;
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'gift_detail.badge_value' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'gift_detail.badge_value' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'gift_detail.badge_offer' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'gift_detail.badge_offer' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Gift · Zelf kiezen', updated_at = now() WHERE key = 'gift_detail.gift_credit' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Gift · Your Choice', updated_at = now() WHERE key = 'gift_detail.gift_credit' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'mygifts.badge.value' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'mygifts.badge.value' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'mygifts.badge.offer' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'mygifts.badge.offer' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Gift · Zelf kiezen', updated_at = now() WHERE key = 'mygifts.gift_credit' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Gift · Your Choice', updated_at = now() WHERE key = 'mygifts.gift_credit' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'gift.detail.badge_value' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'gift.detail.badge_value' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'gift.detail.badge_offer' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'gift.detail.badge_offer' AND locale = 'en';
UPDATE lg_cms_content SET value = '{amount} Gift · Zelf kiezen', updated_at = now() WHERE key = 'gift.detail.flex_title' AND locale = 'nl';
UPDATE lg_cms_content SET value = '{amount} Gift · Your Choice', updated_at = now() WHERE key = 'gift.detail.flex_title' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Kies je bedrag', updated_at = now() WHERE key = 'gift.detail.flex_title_choose' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Choose your amount', updated_at = now() WHERE key = 'gift.detail.flex_title_choose' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'gift.card.value_badge' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'gift.card.value_badge' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'gift.card.offer_badge' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'gift.card.offer_badge' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'place.gifts.filter.value' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'place.gifts.filter.value' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'place.gifts.filter.offer' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'place.gifts.filter.offer' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Zelf kiezen', updated_at = now() WHERE key = 'give.refine.type_value' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Your Choice', updated_at = now() WHERE key = 'give.refine.type_value' AND locale = 'en';
UPDATE lg_cms_content SET value = 'Verrassing', updated_at = now() WHERE key = 'give.refine.type_offer' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'Surprise', updated_at = now() WHERE key = 'give.refine.type_offer' AND locale = 'en';
UPDATE lg_cms_content SET value = 'ZELF KIEZEN', updated_at = now() WHERE key = 'gift.v2.credit_pill' AND locale = 'nl';
UPDATE lg_cms_content SET value = 'YOUR CHOICE', updated_at = now() WHERE key = 'gift.v2.credit_pill' AND locale = 'en';
COMMIT;
-- My Gifts brief 10 Nov 2026 (point 4): the approved EN tab name is "Purchased" (NL "Zelf gekocht" already matches).
UPDATE lg_cms_content SET value = 'Purchased', updated_at = now() WHERE key = 'nav.gift.tabs.bought' AND locale = 'en';
