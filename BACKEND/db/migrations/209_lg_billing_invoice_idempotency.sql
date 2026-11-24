-- Migration 209: one lg_billing_invoices row per Mollie payment (KNOWN_ISSUES #29).
--
-- recordInvoice() now checks first and treats a unique violation as "already recorded", so it is safe with or without this index and the
-- backend can ship in either order. The index is what makes it safe under a real race: two deliveries that both pass the check.
-- Rows with no mollie_payment_id are not covered. One row per payment, not per payment and status: a payment that later changes status
-- updates its own row (see recordInvoice).
--
-- Stops with a clear message and changes nothing if live data already breaks the rule. Find the rows first:
--   SELECT mollie_payment_id, count(*) FROM lg_billing_invoices WHERE mollie_payment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
-- Live check on 6 Nov 2026: 66 rows, 66 distinct payment ids, no duplicates.
--
-- RLS is already on for this table (migrations 121, 200); nothing here opens access. Safe to re-run.

BEGIN;

-- Holds off new invoices between the check and the index, so a row cannot slip in and turn the clear message into a raw index error.
LOCK TABLE lg_billing_invoices IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  duplicate_payments int;
  surplus_rows int;
BEGIN
  SELECT count(*), coalesce(sum(n - 1), 0) INTO duplicate_payments, surplus_rows FROM (
    SELECT count(*) AS n FROM lg_billing_invoices WHERE mollie_payment_id IS NOT NULL GROUP BY mollie_payment_id HAVING count(*) > 1
  ) d;
  IF duplicate_payments > 0 THEN
    RAISE EXCEPTION 'migration 209 stopped: % Mollie payment(s) have more than one lg_billing_invoices row (% surplus row(s)). Nothing was changed. Resolve these by hand first; see this file''s header.', duplicate_payments, surplus_rows;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_lg_billing_invoices_mollie_payment ON lg_billing_invoices(mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;

-- Same column, same predicate as the index above, so this one no longer does anything.
DROP INDEX IF EXISTS idx_lg_billing_invoices_mollie_payment;

COMMIT;

NOTIFY pgrst, 'reload schema';
