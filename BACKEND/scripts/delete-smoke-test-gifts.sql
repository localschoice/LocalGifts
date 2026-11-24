-- ============================================================
-- delete-smoke-test-gifts.sql
-- Removes every "[SMOKE TEST]" Gift and the test purchases / checkouts that block deleting it.
-- Run in the Supabase SQL editor. It is ONE transaction: if anything blocks (an unexpected link, an immutable table),
-- everything is rolled back and nothing changes. Scope is only rows tied to Gifts whose title contains "[SMOKE TEST]".
-- Step 1 shows what will be removed. Step 2 deletes. Read the Step 1 numbers before running Step 2.
-- ============================================================

-- ─── STEP 1: preview (read-only) ────────────────────────────────────────────
WITH g AS (
  SELECT id FROM gifts WHERE title_en ILIKE '%[SMOKE TEST]%' OR title_nl ILIKE '%[SMOKE TEST]%'
)
SELECT
  (SELECT count(*) FROM g)                                                                        AS smoke_gifts,
  (SELECT count(*) FROM gift_instances WHERE gift_template_id IN (SELECT id FROM g))             AS test_purchases,
  (SELECT count(*) FROM lg_checkout_intents WHERE gift_template_id IN (SELECT id FROM g))        AS test_checkouts,
  (SELECT count(*) FROM gift_review_requests WHERE gift_id IN (SELECT id FROM g))                AS review_requests,
  (SELECT count(*) FROM lg_payout_batch_gift_instances
     WHERE gift_instance_id IN (SELECT id FROM gift_instances WHERE gift_template_id IN (SELECT id FROM g))) AS payout_lines,
  (SELECT count(*) FROM partners WHERE onboarding_gift_id IN (SELECT id FROM g))                 AS partners_pointing_at_them;

-- ─── STEP 2: delete (run this whole block together) ─────────────────────────
BEGIN;

CREATE TEMP TABLE _smoke_gifts ON COMMIT DROP AS
  SELECT id FROM gifts WHERE title_en ILIKE '%[SMOKE TEST]%' OR title_nl ILIKE '%[SMOKE TEST]%';
CREATE TEMP TABLE _smoke_instances ON COMMIT DROP AS
  SELECT id FROM gift_instances WHERE gift_template_id IN (SELECT id FROM _smoke_gifts);

-- links that point at them without cascading
UPDATE partners SET onboarding_gift_id = NULL WHERE onboarding_gift_id IN (SELECT id FROM _smoke_gifts);
DELETE FROM lg_payout_batch_gift_instances WHERE gift_instance_id IN (SELECT id FROM _smoke_instances);
DELETE FROM gift_review_requests WHERE gift_id IN (SELECT id FROM _smoke_gifts);
DELETE FROM lg_checkout_intents WHERE gift_template_id IN (SELECT id FROM _smoke_gifts);

-- the test purchases (redemptions, delivery attempts, schedule history cascade; wrapped stories keep their row with the link cleared)
DELETE FROM gift_instances WHERE id IN (SELECT id FROM _smoke_instances);

-- the gifts themselves (their tags / wishes / categories cascade)
DELETE FROM gifts WHERE id IN (SELECT id FROM _smoke_gifts);

-- Check the result, then COMMIT (or ROLLBACK to undo everything):
SELECT count(*) AS smoke_gifts_left FROM gifts WHERE title_en ILIKE '%[SMOKE TEST]%' OR title_nl ILIKE '%[SMOKE TEST]%';

COMMIT;
