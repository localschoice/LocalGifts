-- ============================================================
-- Migration: 171_gift_give_wishes
-- Review-doc item 15 ("Give Flow — Reason, Gift Wishes & Admin Selection")
-- — a new Gift→wish mapping table for the "What would make them happy?"
-- question's fixed 10-option list (constants/give.js:GIVE_WISH_KEYS).
--
-- Deliberately NOT a `give_taxonomy_items` row group like
-- category/preference/occasion (see constants/give.js's own comment for
-- the full reasoning): the client wants a fixed, non-admin-editable
-- 10-item list, so `wish_key` is plain CHECK-constrained text pointing
-- directly at the constant list — no UUID indirection, no join to
-- give_taxonomy_items, nothing for Taxonomy Settings to accidentally
-- expose.
--
-- Shape mirrors gift_give_preferences (composite PK, ON DELETE CASCADE
-- from gifts) since both are a capped multi-select per Gift (<=3), not
-- gift_give_occasions' uncapped shape. `created_at` included from the
-- start (not added in a follow-up migration like 138 had to for the other
-- three join tables) specifically so getInventoryVersion() can fold this
-- table in immediately.
-- ============================================================

CREATE TABLE IF NOT EXISTS gift_give_wishes (
  gift_id    uuid NOT NULL REFERENCES gifts(id) ON DELETE CASCADE,
  wish_key   text NOT NULL CHECK (wish_key IN (
    'switch_off',
    'quality_time',
    'evening_taken_care_of',
    'treat_themselves',
    'something_different',
    'moment_to_self',
    'fresh_look',
    'job_sorted',
    'hobby',
    'home_nicer'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gift_id, wish_key)
);

CREATE INDEX IF NOT EXISTS idx_gift_give_wishes_wish_key ON gift_give_wishes (wish_key);

ALTER TABLE gift_give_wishes ENABLE ROW LEVEL SECURITY;

-- Same posture as the other gift_give_* join tables (137_give_taxonomy.sql)
-- — no anon/authenticated policies at all; every real read (the Give
-- matching engine) and write (admin Gift wish tagging) goes through
-- supabaseAdmin (service role, bypasses RLS), never a public policy.
