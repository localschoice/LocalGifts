-- 242_gift_show_value_on_voucher.sql
-- Client request 26 Nov 2026: an optional checkbox in the Surprise Gift Maker, "Toon waarde op de cadeaubon" / "Show value on voucher".
-- Unchecked by default. Only meaningful for a Surprise (type 'offer'); a Choice (value) Gift prints its own amount as before.
--
-- Rule (enforced by the backend, lg.voucher.service.js): the t.w.v. line on a Surprise voucher is printed only when this is true AND the
-- viewer is the purchaser (the buyer's Given view, or the buyer's own Self Receive Gift). The recipient of a gift never gets the value:
-- not in the Gift Reveal, not on their voucher, not on the terms page. The flag is frozen in the terms snapshot at purchase
-- (amounts.show_value_on_voucher), so a later edit never changes an already sold voucher. The voucher colour is unchanged (it still
-- follows the Admin-verified reference value).
--
-- Customer-visible, so a live Gift's change goes through Admin review (REVIEWED_GIFT_FIELDS).
-- Safe to re-run. The backend reads and writes without this column until it exists.

ALTER TABLE gifts ADD COLUMN IF NOT EXISTS show_value_on_voucher boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN gifts.show_value_on_voucher IS 'Surprise only: print the verified t.w.v. on the voucher, and then only for the purchaser (never the recipient). Default false.';
