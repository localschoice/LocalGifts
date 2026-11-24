-- ============================================================
-- Migration: 168_lg_card_recipient_profile
-- Review-doc item 6 ("LG Card") — real gap found while building "My
-- Gifts" integration: gift_instances.recipient_profile_id (migration 130,
-- "RCV-02 claim target") is how a GIFTED recipient's ownership gets
-- established when they sign in and reveal their gift
-- (lg.reveal.service.js:claimGiftInstance) — without the equivalent column
-- on lg_cards, a card gifted to someone would never show up in their own
-- "My Gifts"/My Cards list once they claim it, unlike every normal Gift.
-- ============================================================

ALTER TABLE lg_cards
  ADD COLUMN IF NOT EXISTS recipient_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_lg_cards_recipient_profile ON lg_cards(recipient_profile_id);
