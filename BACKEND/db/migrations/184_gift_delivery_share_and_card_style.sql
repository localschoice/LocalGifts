-- ============================================================
-- Migration: 184_gift_delivery_share_and_card_style
-- #52 update (client, 15 Oct 2026) - part C:
--   1. A third delivery method, 'share': the buyer shares the Gift's unique link
--      themselves (copy link, WhatsApp, messages...). No recipient email is
--      collected and no email is sent. The Gift is delivered (usable) right away.
--   2. The card the buyer chose: 'classic' (today's Gift card) or 'wrapped'.
-- Applies to gift_instances and lg_checkout_intents (lg_cards is a different
-- product and is unchanged). Existing rows are untouched: they are all 'now' /
-- 'scheduled' and become card_style 'classic'. Safe to re-run.
-- ============================================================

ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_delivery_mode_check;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_delivery_mode_check CHECK (delivery_mode IN ('now', 'scheduled', 'share'));
ALTER TABLE lg_checkout_intents DROP CONSTRAINT IF EXISTS lg_checkout_intents_delivery_mode_check;
ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_delivery_mode_check CHECK (delivery_mode IN ('now', 'scheduled', 'share'));

-- "Share yourself" has no recipient email by design.
ALTER TABLE gift_instances DROP CONSTRAINT IF EXISTS gift_instances_gift_recipient_when_gift;
ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_gift_recipient_when_gift CHECK (is_gift = false OR recipient_email IS NOT NULL OR delivery_mode = 'share');
ALTER TABLE lg_checkout_intents DROP CONSTRAINT IF EXISTS lg_checkout_intents_gift_recipient_when_gift;
ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_gift_recipient_when_gift CHECK (is_gift = false OR recipient_email IS NOT NULL OR delivery_mode = 'share');

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_style text NOT NULL DEFAULT 'classic' CHECK (card_style IN ('classic', 'wrapped'));
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_style text NOT NULL DEFAULT 'classic' CHECK (card_style IN ('classic', 'wrapped'));
