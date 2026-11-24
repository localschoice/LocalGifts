-- Migration: 006_referral_sync_trigger.sql
--
-- Keeps customers.total_referrals and customers.total_credit_cents in sync
-- automatically whenever a row is inserted into the referrals table.
--
-- The trigger resolves the customer who owns the referrer pass, then
-- recalculates both totals across ALL passes belonging to that customer
-- (a customer may hold multiple passes, each with its own referral history).
--
-- Run this in the Supabase SQL editor after 008_referrals_partners.sql.

CREATE OR REPLACE FUNCTION sync_customer_referral_totals()
RETURNS TRIGGER AS $$
DECLARE
  v_customer_id uuid;
BEGIN
  -- Find the customer who owns the referrer pass
  SELECT customer_id INTO v_customer_id
  FROM passes WHERE id = NEW.referrer_pass_id;

  -- Only sync if the pass has a linked customer
  IF v_customer_id IS NOT NULL THEN
    UPDATE customers SET
      total_referrals = (
        SELECT COUNT(*) FROM referrals r
        JOIN passes p ON p.id = r.referrer_pass_id
        WHERE p.customer_id = v_customer_id
      ),
      total_credit_cents = (
        SELECT COALESCE(SUM(r.credit_cents), 0) FROM referrals r
        JOIN passes p ON p.id = r.referrer_pass_id
        WHERE p.customer_id = v_customer_id
      )
    WHERE id = v_customer_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER referrals_sync_customer_totals
AFTER INSERT ON referrals
FOR EACH ROW EXECUTE FUNCTION sync_customer_referral_totals();
