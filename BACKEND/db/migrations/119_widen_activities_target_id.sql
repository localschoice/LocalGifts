-- Migration: 119_widen_activities_target_id.sql
-- Fixes a silent insert failure discovered during Phase 1 LG webhook testing
-- (TASK 1C/1D, see BACKEND/LG_BACKEND_ASSESSMENT.md).
--
-- 070_activities_read_target.sql typed target_id as uuid, assuming every
-- deep-link id would be a real internal uuid (pass_id metadata keys already
-- carry the internal passes.id uuid — see webhook.service.js:applyUserReferral
-- and linkPassToCustomer, both of which pass the uuid, not the public
-- 12-char pass code). The four Localgifts activity types added later
-- (constants/activities.js: LG_GIFT_DELIVERED, LG_GIFT_DELIVERY_FAILED,
-- LG_GIFT_REDEEMED, LG_GIFT_REFUNDED) key their target off gift_id_public
-- instead — a nanoid(12) string, not a uuid — so every insert of these four
-- types has been rejected by Postgres at the uuid type-check and silently
-- swallowed by activity.service.js:createActivity's catch-and-log (by
-- design, so a notification failure never blocks the caller's real work).
-- In practice this means these four notification types have likely never
-- landed in any customer's activity feed since they were introduced.
--
-- Fix: widen target_id from uuid to text. This is backward compatible —
-- every existing uuid value casts losslessly to its text representation,
-- and every reader compares target_id as an opaque string already (no code
-- in this repo runs a uuid-typed operator against it — see the audit note
-- at the bottom of this file). No frontend change needed: gift_id_public
-- keeps working as the deep-link id everywhere it's already used, and
-- existing pass/benefit/credit target_id values are unaffected.

ALTER TABLE activities
  ALTER COLUMN target_id TYPE text USING target_id::text;

-- ─── Audit trail (informational only, not executed) ────────────────────────
-- Confirmed via `git grep -n "target_id"` across BACKEND/ before writing this
-- migration: every read of activities.target_id is a plain equality/select
-- through supabase-js (services/activity.service.js:resolveTarget/
-- toActivityPayload) — no uuid-specific Postgres operator (::uuid cast,
-- uuid_generate_*, gen_random_uuid() default, or a uuid[] array column)
-- is ever applied to this column. Safe to widen with no other code changes.
