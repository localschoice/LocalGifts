-- ============================================================
-- Migration: 210_lg_commit_redemption
--
-- Makes a successful redemption and its ledger row one database
-- transaction.
--
-- Before: services/lg.scan.service.js updated gift_instances (status +
-- balance) and then inserted the gift_redemptions row in a second call. If
-- the insert failed, the error was only logged: the Gift's balance had gone
-- down, but the ledger - which payouts, sales lists and the financial
-- overview read - never heard of the redemption. The business could miss a
-- payout for money its customer had already spent.
--
-- After: lg_commit_redemption() does the guarded UPDATE and the INSERT in one
-- function call (one transaction). Either both land or neither does.
--
-- The UPDATE keeps the exact optimistic-concurrency guard the service already
-- used: same status, same balance (or NULL balance for an Offer), and no
-- refund lock. Zero rows matched = another redemption or a refund won the
-- race; the function returns false and writes nothing, and the service
-- re-reads and re-checks, as before.
--
-- Rejected attempts are unchanged (plain insert from the service): they move
-- no money, so a missed rejected row cannot cost anyone a payout.
--
-- Safe to apply before or after the backend deploy: the backend falls back to
-- the old two-step write if this function does not exist yet.
-- ============================================================

CREATE OR REPLACE FUNCTION public.lg_commit_redemption(
  p_instance_id      uuid,
  p_expected_status  text,
  p_expected_balance integer,  -- NULL for an Offer
  p_new_status       text,
  p_new_balance      integer,  -- NULL for an Offer
  p_location_id      uuid,
  p_amount_cents     integer,
  p_device           text
) RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE gift_instances
     SET status = p_new_status,
         balance_cents = p_new_balance
   WHERE id = p_instance_id
     AND status = p_expected_status
     AND refund_lock IS NULL
     AND balance_cents IS NOT DISTINCT FROM p_expected_balance;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN false;
  END IF;

  INSERT INTO gift_redemptions (
    gift_instance_id, location_id, staff_partner_member_id, amount_cents,
    balance_before_cents, balance_after_cents, result, reject_reason, device
  ) VALUES (
    p_instance_id, p_location_id, NULL, p_amount_cents,
    p_expected_balance, p_new_balance, 'success', NULL, p_device
  );

  RETURN true;
END;
$$;

-- Same lockdown as migration 200: only the backend (service_role) may call it.
REVOKE EXECUTE ON FUNCTION public.lg_commit_redemption(uuid, text, integer, text, integer, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lg_commit_redemption(uuid, text, integer, text, integer, uuid, integer, text) TO service_role;

-- Make the new function visible to the API right away.
NOTIFY pgrst, 'reload schema';
