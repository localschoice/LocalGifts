-- 265: Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026).
--
-- Step 2 of the Gift checkout now offers two card types: a Personal card (the existing Gift Reveal card) or an Invitation (the approved
-- Invite editor). Only the chosen type is saved into the Gift. An Invitation becomes a real invitation (lg_invitations, migration 264) at
-- payment, once, linked to the checkout intent and the issued Gift.
--
--   lg_checkout_intents.card_type         'card' | 'invitation' | NULL (no choice made yet / a checkout from before this release = card)
--   lg_checkout_intents.invitation_draft  the Invitation editor draft while checking out (sanitized again when the invitation is created)
--   gift_instances.card_type              the card type as bought, frozen at issue (NULL on older Gifts = personal card)
--   lg_invitations.kind                   'standalone' (free Invite, as before) | 'gift' (part of a Gift purchase)
--   lg_invitations.gift_instance_id       the Gift a Gift-linked invitation belongs to (one invitation per Gift)
--   lg_invitations.checkout_intent_id     the checkout it was created from (one invitation per checkout: a repeated payment notification
--                                         can never create a second one)
--
-- The invitation never owns, claims or redeems the Gift: ownership and redemption stay on gift_instances exactly as before. Cancelling the
-- invitation or an RSVP "No" never touches the Gift. Safe to re-run. The backend tolerates this migration not being applied yet (Step 2
-- then offers only the Personal card).
BEGIN;

ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS card_type text;
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS invitation_draft jsonb;
ALTER TABLE gift_instances ADD COLUMN IF NOT EXISTS card_type text;

ALTER TABLE lg_invitations ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'standalone';
ALTER TABLE lg_invitations ADD COLUMN IF NOT EXISTS gift_instance_id uuid REFERENCES gift_instances(id) ON DELETE SET NULL;
ALTER TABLE lg_invitations ADD COLUMN IF NOT EXISTS checkout_intent_id uuid REFERENCES lg_checkout_intents(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_card_type_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_card_type_check CHECK (card_type IS NULL OR card_type IN ('card', 'invitation'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_checkout_intents_invitation_draft_check') THEN
    ALTER TABLE lg_checkout_intents ADD CONSTRAINT lg_checkout_intents_invitation_draft_check
      CHECK (invitation_draft IS NULL OR (jsonb_typeof(invitation_draft) = 'object' AND octet_length(invitation_draft::text) <= 20000));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_instances_card_type_check') THEN
    ALTER TABLE gift_instances ADD CONSTRAINT gift_instances_card_type_check CHECK (card_type IS NULL OR card_type IN ('card', 'invitation'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lg_invitations_kind_check') THEN
    ALTER TABLE lg_invitations ADD CONSTRAINT lg_invitations_kind_check CHECK (kind IN ('standalone', 'gift'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_invitations_checkout_intent ON lg_invitations (checkout_intent_id) WHERE checkout_intent_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_invitations_gift_instance ON lg_invitations (gift_instance_id) WHERE gift_instance_id IS NOT NULL;

COMMENT ON COLUMN lg_checkout_intents.card_type IS 'V9 (3 Dec 2026): Step 2 card type, card | invitation. NULL = not chosen yet / older checkout (personal card).';
COMMENT ON COLUMN lg_checkout_intents.invitation_draft IS 'V9: the Invitation editor draft during checkout; the invitation itself is created at payment.';
COMMENT ON COLUMN gift_instances.card_type IS 'V9: the card type as bought (card | invitation), frozen at issue. NULL on older Gifts = personal card.';
COMMENT ON COLUMN lg_invitations.kind IS 'V9: standalone (free Invite) | gift (created at payment of a Gift with the Invitation card type). Never owns the Gift.';
COMMENT ON COLUMN lg_invitations.gift_instance_id IS 'V9: the Gift a Gift-linked invitation belongs to. Ownership and redemption stay on gift_instances.';
COMMENT ON COLUMN lg_invitations.checkout_intent_id IS 'V9: the checkout a Gift-linked invitation was created from (unique: created once).';

COMMIT;

NOTIFY pgrst, 'reload schema';
