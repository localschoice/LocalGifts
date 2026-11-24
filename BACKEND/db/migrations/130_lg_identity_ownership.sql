-- ============================================================
-- Migration: 130_lg_identity_ownership
-- TASK 20 — Identity & Ownership Backend (Favorites, My Gifts, Given,
-- AUTH-01, RCV-02). See docs/LG_USER_GAP_ANALYSIS.md §12/§13, open
-- questions #5/#7, and this task's own CURRENT_TASK_PROMPT.md.
--
-- Two independent, additive changes:
--
-- 1. Widen `likes.entity_type` to include 'gift' (Part 1). Place favoriting
--    already works with zero schema change — LG "Place" is the same
--    `locations` row `entity_type='location'` already targets. Only Gift
--    favoriting needs this. Matches this project's established pattern of
--    extending a CHECK constraint additively rather than a schema rewrite
--    (e.g. 117_localgifts_core.sql's `payments.product` discriminator).
--
-- 2. `gift_instances.recipient_profile_id` (Part 4, RCV-02) — the missing
--    link a claimed received-gift needs to show up in the claiming
--    account's My Gifts list. Nullable, additive, mirrors the existing
--    `buyer_profile_id` column's shape/index exactly (same migration,
--    117_localgifts_core.sql:58,87).
-- ============================================================

-- ─── Part 1: widen likes for Gift favoriting ────────────────────────────────

ALTER TABLE likes DROP CONSTRAINT IF EXISTS likes_entity_type_check;
ALTER TABLE likes ADD CONSTRAINT likes_entity_type_check CHECK (entity_type IN ('location', 'deal', 'gift'));

-- ─── Part 4: recipient_profile_id (RCV-02 claim target) ─────────────────────

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS recipient_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_gift_instances_recipient_profile ON gift_instances(recipient_profile_id);
