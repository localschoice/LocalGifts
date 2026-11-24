-- 236_purchase_flow_gift_service.sql
--
-- Client brief "Universal Purchase Flow, Gift Personalisation & Gift Service" (23 Nov 2026).
--
--   personalisation_mode   the choice made in the one purchase popup: 'guided' (2A occasion -> 2B card), 'editor' (the existing Gift
--                          Editor) or 'none' (continue without Gift Reveal). Stored on the checkout intent and frozen on the Gift.
--                          NULL = a checkout started before this release (treated as the existing editor).
--   reveal_share_token     Self Receive with a Gift Reveal: a SEPARATE link the buyer can share. It only opens the Reveal; it never gives
--                          the QR code, the Gift code, the secure Gift link, claiming or Gift management (enforced by its own endpoint,
--                          GET /api/lg/reveal-share/:token). NULL for a gift to someone else and for a purchase without Gift Reveal.
--
-- The universal Gift Service fee (EUR 1.99 on every purchase) needs no schema change: it is lg_checkout_intents.service_fee_cents, computed
-- by the server (services/lg.checkout.service.js:resolveCheckoutFees).
--
-- Safe to re-run. The backend tolerates this migration not being applied yet (the columns are written / read in their own statements).

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS personalisation_mode text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS personalisation_mode text;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS reveal_share_token text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_personalisation_mode_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_personalisation_mode_check
      CHECK (personalisation_mode IS NULL OR personalisation_mode IN ('guided', 'editor', 'none'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_personalisation_mode_check') THEN
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_personalisation_mode_check
      CHECK (personalisation_mode IS NULL OR personalisation_mode IN ('guided', 'editor', 'none'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS gift_instances_reveal_share_token_key ON gift_instances (reveal_share_token) WHERE reveal_share_token IS NOT NULL;

COMMENT ON COLUMN lg_checkout_intents.personalisation_mode IS 'Purchase popup choice: guided | editor | none (23 Nov 2026 purchase flow). NULL = before this release.';
COMMENT ON COLUMN gift_instances.personalisation_mode IS 'Purchase popup choice frozen at issue: guided | editor | none.';
COMMENT ON COLUMN gift_instances.reveal_share_token IS 'Self Receive + Gift Reveal: Reveal-only share link token (no QR / code / ownership). NULL otherwise.';
