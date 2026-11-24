-- 221: EN Gift type name Your Choice -> Free Choice in the LG CMS (13 Nov 2026 ONE MASTER §01: EN 'Gift Credit — Free Choice').
-- NL stays Zelf kiezen / Verrassing. Same keys migration 213 wrote; only EN rows that carry the old name change. Idempotent.
BEGIN;
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'gift_detail.badge_value' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = 'Gift · Free Choice', updated_at = now() WHERE key = 'gift_detail.gift_credit' AND locale = 'en' AND value <> 'Gift · Free Choice';
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'mygifts.badge.value' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = 'Gift · Free Choice', updated_at = now() WHERE key = 'mygifts.gift_credit' AND locale = 'en' AND value <> 'Gift · Free Choice';
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'gift.detail.badge_value' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = '{amount} Gift · Free Choice', updated_at = now() WHERE key = 'gift.detail.flex_title' AND locale = 'en' AND value <> '{amount} Gift · Free Choice';
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'gift.card.value_badge' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'place.gifts.filter.value' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = 'Free Choice', updated_at = now() WHERE key = 'give.refine.type_value' AND locale = 'en' AND value <> 'Free Choice';
UPDATE lg_cms_content SET value = 'FREE CHOICE', updated_at = now() WHERE key = 'gift.v2.credit_pill' AND locale = 'en' AND value <> 'FREE CHOICE';
COMMIT;
