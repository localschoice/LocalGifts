-- ============================================================
-- 215: one Value Gift with several amounts (client decision 11 Nov 2026, "Amounts per Gift")
--
-- `gifts.enabled_value_cents` = the amounts (face value, integer cents) a multi-amount Value Gift offers, chosen by its business from the
-- fixed voucher amounts (EUR 10, 25, 50, 75, 100). It is set only together with `is_flexible_value = true` on a Value Gift; the backend
-- keeps `value_cents` / `price_cents` on the lowest amount for catalog display ("From EUR X"). The buyer picks one amount; the charge is
-- amount + flexible_markup_cents, and the issued Gift carries that amount and its voucher colour (unchanged webhook logic).
-- A flexible Gift with NULL here is the old hidden Flexible Voucher (Review 16 Oct #45) and stays off sale.
--
-- Additive only: a nullable column and a CHECK. Every existing Gift has NULL and keeps working exactly as before; issued Gifts, purchases
-- and redemptions are not touched. Safe to re-run. Apply BEFORE the backend that reads the column.
-- ============================================================
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS enabled_value_cents integer[];

ALTER TABLE gifts DROP CONSTRAINT IF EXISTS gifts_enabled_value_cents_check;
ALTER TABLE gifts ADD CONSTRAINT gifts_enabled_value_cents_check CHECK (
  enabled_value_cents IS NULL
  OR (
    type = 'value'
    AND is_flexible_value = true
    AND cardinality(enabled_value_cents) BETWEEN 1 AND 5
    AND enabled_value_cents <@ ARRAY[1000, 2500, 5000, 7500, 10000]
  )
);

COMMENT ON COLUMN gifts.enabled_value_cents IS 'Amounts (cents) a multi-amount Value Gift offers; subset of 1000,2500,5000,7500,10000. NULL = not a multi-amount Gift.';

NOTIFY pgrst, 'reload schema';
