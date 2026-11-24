/**
 * constants/payouts.js
 *
 * Vendor Manual Payout feature. LC_COMMISSION_PERCENT is currently 0 (not
 * charged) but wired through payout.service.js's calculation, so turning it
 * on later is a one-constant change — no code elsewhere needs to change.
 *
 * PAYOUT_DAY is informational copy only, shown to vendors as "when we pay
 * out" (Settings payout-details agreement text, Business OS Payouts tab).
 * It is NOT a cron trigger — Admin creates payout batches on demand at any
 * time (see admin.payouts.service.js#createPayoutBatch).
 */

export const LC_COMMISSION_PERCENT = 0;

export const PAYOUT_DAY = 'Monday';

export const PAYOUT_TERMS_VERSION = 'v1';

export const PAYOUT_TERMS_TEXT =
  `Locals Choice pays out on ${PAYOUT_DAY} each week for the prior period's completed, ` +
  `non-refunded orders, less applicable payment processing costs and commission. ` +
  `If an order is refunded after it has already been paid out, the refunded amount is ` +
  `deducted from your next payout.`;

export function calculateCommissionCents(grossCents) {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0;
  return Math.round(grossCents * (LC_COMMISSION_PERCENT / 100));
}
