-- 254_self_reveal_recipient.sql
--
-- Checkout brief 02 (30 Nov 2026), Receive Yourself (Zelf ontvangen) + optional Gift Reveal.
--
-- The buyer keeps the Gift (ownership, QR code, Gift code, redemption). When a Gift Reveal is added, Step 3 asks for the Reveal
-- recipient's name and email, and after payment that person gets ONE email with the Reveal-only link (/reveal-share/<token>, migration
-- 236). These columns are deliberately separate from recipient_name / recipient_email: those mean "the person who owns the Gift" for a
-- Gift sent to someone else, and are used for claiming. The Reveal recipient never owns, claims or redeems anything.
--
--   lg_checkout_intents.reveal_recipient_name / _email   collected on Step 3 (Self Receive + Gift Reveal only)
--   gift_instances.reveal_recipient_name / _email        frozen at issue
--   gift_instances.reveal_share_sent_at                  set when the Reveal email is handed to the mail provider (sent once)
--   gift_instances.reveal_share_opened_at                first time the Reveal recipient opened the link from that email. This is the
--                                                        Reveal only: the Gift's own revealed_at / delivered_at are never touched.
--
-- Safe to re-run. The backend tolerates this migration not being applied yet (Step 3 then works as before, without the email).

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS reveal_recipient_name text;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS reveal_recipient_email text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_recipient_name text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_recipient_email text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_sent_at timestamptz;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_opened_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_reveal_recipient_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_reveal_recipient_check
      CHECK ((reveal_recipient_name IS NULL OR char_length(reveal_recipient_name) <= 80)
         AND (reveal_recipient_email IS NULL OR (char_length(reveal_recipient_email) <= 254 AND reveal_recipient_email LIKE '%_@_%')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_reveal_recipient_check') THEN
    -- a Gift sent to someone else never has a separate Reveal recipient (its recipient owns the Gift)
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_reveal_recipient_check
      CHECK ((reveal_recipient_name IS NULL AND reveal_recipient_email IS NULL) OR is_gift = false);
  END IF;
END $$;

COMMENT ON COLUMN lg_checkout_intents.reveal_recipient_name IS 'Self Receive + Gift Reveal: name of the person who gets the Reveal-only email (no ownership).';
COMMENT ON COLUMN lg_checkout_intents.reveal_recipient_email IS 'Self Receive + Gift Reveal: email of the person who gets the Reveal-only email (no ownership).';
COMMENT ON COLUMN gift_instances.reveal_recipient_name IS 'Self Receive + Gift Reveal: Reveal recipient name, frozen at issue. Never an owner of the Gift.';
COMMENT ON COLUMN gift_instances.reveal_recipient_email IS 'Self Receive + Gift Reveal: Reveal recipient email, frozen at issue. Never used for claiming.';
COMMENT ON COLUMN gift_instances.reveal_share_sent_at IS 'When the Reveal-only email was sent to reveal_recipient_email (sent once).';
COMMENT ON COLUMN gift_instances.reveal_share_opened_at IS 'First time the Reveal recipient opened the Reveal-only link from that email. Reveal only, not the Gift.';
