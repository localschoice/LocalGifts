-- 228: Gift Flow V4.4 + V16 copy library (client packs 17-18 Nov 2026). Idempotent.
-- The sender's personal card as it was chosen in checkout, frozen on the issued Gift (never regenerated from a later copy-library change):
--   card_enabled       false = "Doorgaan zonder persoonlijke kaart": the recipient Reveal skips the card scene (no blank card)
--   card_copy          { set_id, locale, front: { kicker, headline: [line1, line2], accent, closing } | null, back_suggestion,
--                        back_variant, card_label, front_edited }   (front null = the existing occasion copy, unchanged)
--   card_emoji         one of the 10 approved emoji (Unicode, incl. skin tone for fist / folded hands); null = the default outlined heart
--   card_display_name  the name ON the card ("Voor ..."), separate from the delivery recipient name
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_copy jsonb;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_emoji text;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_display_name text;

ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_copy jsonb;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_emoji text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_display_name text;

DO $$ BEGIN
  ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_card_display_name_len CHECK (card_display_name IS NULL OR char_length(card_display_name) <= 40);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_card_emoji_len CHECK (card_emoji IS NULL OR char_length(card_emoji) <= 8);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_card_display_name_len CHECK (card_display_name IS NULL OR char_length(card_display_name) <= 40);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN gift_instances.card_copy IS 'Gift Flow V4.4: the resolved card front/back suggestion as bought (V16 copy library set id + texts); immutable after issue.';
