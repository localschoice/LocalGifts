-- ============================================================
-- Migration: 141_give_gift_category_transaction
-- Give Admin (track 02) — TASK 3: a real, atomic write for "assign/change
-- a Gift's Give category" (spec §8: "Use transactional writes where one
-- Admin action changes multiple linked records" — this is exactly that:
-- changing a Gift's category must also clear any existing
-- gift_give_preferences rows in the SAME transaction, since a preference
-- is tied to one category and can't validly carry over to a new one).
--
-- A plpgsql function body runs as part of the single implicit transaction
-- its one RPC call represents — if either statement below raises, the
-- whole call rolls back, both statements together or neither. This is real
-- atomicity, not two sequential JS-side calls hoping neither one fails
-- between them.
--
-- The existing `enforce_gift_give_category_group()` trigger (137_give_taxonomy.sql)
-- still fires on the INSERT below and rejects a category_id that isn't a
-- real category-group taxonomy item — not re-validated here, relied on.
-- ============================================================

CREATE OR REPLACE FUNCTION admin_set_gift_give_category(p_gift_id uuid, p_category_id uuid)
RETURNS void AS $$
BEGIN
  DELETE FROM gift_give_preferences WHERE gift_id = p_gift_id;

  INSERT INTO gift_give_category (gift_id, category_id)
  VALUES (p_gift_id, p_category_id)
  ON CONFLICT (gift_id) DO UPDATE SET category_id = EXCLUDED.category_id;
END;
$$ LANGUAGE plpgsql;
