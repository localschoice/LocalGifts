/**
 * Sales area constants (TASK 13), mirroring the real backend values from
 * `BACKEND/services/business.lg.sales.service.js` (filters) and
 * `BACKEND/constants/localgifts.js` (gift_instances.status,
 * DELIVERY_CORRECTABLE_STATUSES) — kept here as the one place the frontend
 * derives labels/gating from, not re-guessed per page.
 */

export const SALES_FILTER = {
  ALL: 'all',
  PAID: 'paid',
  PENDING: 'pending',
  REFUNDED: 'refunded',
};

/**
 * "Pending" does NOT mean "awaiting payment" — a gift_instances row only
 * ever exists once its payment already succeeded (confirmed in TASK 12;
 * an unpaid checkout attempt has no queryable per-location existence at
 * all, see API_DOCS_LG.md §25). It means the payment succeeded but
 * delivery hasn't completed yet (`scheduled` or `delivery_failed`) — the
 * tab label/description below reflects that real meaning rather than
 * implying a payment-pending state.
 */
export const SALES_FILTER_TABS = [
  { key: SALES_FILTER.ALL, label: 'All' },
  { key: SALES_FILTER.PAID, label: 'Paid' },
  { key: SALES_FILTER.PENDING, label: 'Pending', hint: 'Paid, delivery not yet completed' },
  { key: SALES_FILTER.REFUNDED, label: 'Refunded' },
];

export const GIFT_INSTANCE_STATUS = {
  ACTIVE: 'active',
  SCHEDULED: 'scheduled',
  DELIVERED: 'delivered',
  DELIVERY_FAILED: 'delivery_failed',
  PARTIALLY_REDEEMED: 'partially_redeemed',
  REDEEMED: 'redeemed',
  EXPIRED: 'expired',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
};

export const STATUS_LABEL = {
  active: 'Active',
  scheduled: 'Scheduled',
  delivered: 'Delivered',
  delivery_failed: 'Delivery failed',
  partially_redeemed: 'Partially redeemed',
  redeemed: 'Redeemed',
  expired: 'Expired',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export const STATUS_BADGE_VARIANT = {
  active: 'success',
  scheduled: 'warning',
  delivered: 'success',
  delivery_failed: 'destructive',
  partially_redeemed: 'warning',
  redeemed: 'muted',
  expired: 'muted',
  refunded: 'destructive',
  cancelled: 'muted',
};

/** `locale` is optional: a screen that passes it gets the Dutch decimal comma. */
export function money(cents, locale) {
  const text = ((cents ?? 0) / 100).toFixed(2);
  return `€${locale === 'nl' ? text.replace('.', ',') : text}`;
}

/** "2 nov 2026, 16:22": always Amsterdam time, in the interface language rather than the browser's. */
export function saleDateTime(iso, locale) {
  if (!iso) return null;
  const date = new Date(iso);
  const options = { timeZone: 'Europe/Amsterdam' };
  const tag = locale === 'nl' ? 'nl-NL' : 'en-GB';
  return `${date.toLocaleDateString(tag, { ...options, day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString(tag, { ...options, hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * The one status of a sold Gift as a whole, from the card's own resolved status so the pill, the card and redemption cannot disagree. Delivery,
 * redemption and refund each keep their own row on the page.
 *
 * @returns {{ key: string, variant: string }} `key` under `sales.giftStatus.`
 */
export function saleGiftStatus(sale) {
  const { status, status_reason: reason } = sale.voucher ?? {};
  if (status === 'REFUNDED') return { key: 'refunded', variant: 'destructive' };
  if (status === 'REFUND_PENDING') return { key: 'refund_pending', variant: 'warning' };
  if (status === 'BLOCKED' && reason === 'refund_failed') return { key: 'refund_failed', variant: 'destructive' };
  if (status === 'BLOCKED' && reason === 'chargeback') return { key: 'chargeback', variant: 'destructive' };
  if (status === 'BLOCKED' && reason === 'cancelled') return { key: 'cancelled', variant: 'muted' };
  if (status === 'BLOCKED') return { key: 'blocked', variant: 'destructive' };
  if (status === 'EXPIRED') return { key: 'expired', variant: 'muted' };
  if (status === 'REDEEMED') return { key: 'redeemed', variant: 'muted' };
  if (status === 'PARTIALLY_REDEEMED') return { key: 'partially_redeemed', variant: 'warning' };
  if (sale.status === GIFT_INSTANCE_STATUS.SCHEDULED) return { key: 'scheduled', variant: 'warning' };
  return { key: 'active', variant: 'success' };
}
