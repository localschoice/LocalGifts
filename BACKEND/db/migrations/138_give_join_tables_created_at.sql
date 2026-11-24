-- ============================================================
-- Migration: 138_give_join_tables_created_at
-- Give (track 01) — TASK 2: adds `created_at` to the three Gift→taxonomy
-- join tables (gift_give_category/preferences/occasions), none of which
-- had ANY timestamp column as of 137_give_taxonomy.sql.
--
-- Why: TASK 2's `inventoryVersion` (services/lg.give.service.js) needs to
-- detect when a Gift's Give mapping changes, not just when `gifts` itself
-- changes. These join tables are insert/delete-only (a mapping is replaced
-- by delete+reinsert, never UPDATEd in place — track 02's Admin UI is the
-- only writer), so an `updated_at` trigger would never fire; `created_at`
-- (row birth time) is the right signal here, not `updated_at`.
--
-- Documented limitation (see lg.give.service.js's own getInventoryVersion
-- comment for the full writeup): `created_at` alone can't detect a pure
-- UNMAPPING (a row deleted with nothing new inserted in its place) —
-- getInventoryVersion() also folds in each table's live row COUNT
-- alongside MAX(created_at) specifically to catch that case.
-- ============================================================

ALTER TABLE gift_give_category    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE gift_give_preferences ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE gift_give_occasions   ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
