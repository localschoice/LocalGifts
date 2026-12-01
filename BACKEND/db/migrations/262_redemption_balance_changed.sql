-- #11 Business Redemption Confirmation (1 Dec 2026): duplicate protection.
-- The staff app now sends the balance its confirmation was based on; a redemption against a balance that another redemption already
-- changed is refused with reject_reason 'balance_changed' (services/lg.scan.service.js). This only widens the audit column's check.
-- Until this runs, the service stores such a refusal as 'invalid_status' instead, so nothing breaks before it is applied.
BEGIN;

ALTER TABLE gift_redemptions DROP CONSTRAINT IF EXISTS gift_redemptions_reject_reason_check;
ALTER TABLE gift_redemptions ADD CONSTRAINT gift_redemptions_reject_reason_check
  CHECK (reject_reason IS NULL OR reject_reason IN (
    'expired', 'already_redeemed', 'wrong_location', 'over_balance', 'invalid_status', 'not_yet_delivered', 'not_redeemable', 'refund_locked',
    'balance_changed'
  ));

COMMIT;

NOTIFY pgrst, 'reload schema';
