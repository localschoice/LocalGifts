/**
 * services/business.lg.sales.service.js
 *
 * Merchant-facing Sales list + detail (Phase 4, TASK 12 — spec §7.1-§7.2).
 * Gap 1 from the task brief: no merchant-facing Sales list existed before
 * this — `admin.lg.service.js:listInstances` is admin-only/cross-location,
 * and `business.lg.service.js:getDashboard` only returns a hardcoded
 * recent-10, not a real filterable/paginated/summarized list. This file is
 * the new home for that, scoped to one owned location at a time, same
 * pattern every other business.lg.*.service.js file already uses
 * (assertOwnedLocation from business.lg.service.js, imported not
 * reimplemented).
 *
 * Delivery correction itself lives in services/lg.delivery.service.js
 * (correctDelivery) — this file only resolves ownership and delegates,
 * same who's-asking/what-can-they-do split as business.lg.refund.service.js.
 *
 * ─── Filter mapping (All / Paid / Pending / Refunded — rule 32) ───────────
 * Investigated and stated, not guessed: `gift_instances` rows only ever
 * exist for a payment that already reached Mollie's 'paid' status —
 * insertGiftInstance() (lg.webhook.service.js) is only ever called from the
 * webhook's `status === 'paid'` branch. A genuinely unpaid/abandoned LG
 * checkout attempt leaves a `payments` row (status='pending'/'failed'/etc.)
 * with NO gift_instances row and, critically, NO location_id anywhere on
 * the payments table itself (confirmed against the live schema — payments
 * has no location_id or gift_template_id column; the only location
 * association for an unpaid attempt lives inside Mollie's own metadata,
 * not queryable from Postgres). Surfacing those as location-scoped "Pending
 * sales" would need either a live Mollie metadata lookup per pending
 * payment (impractical for a list endpoint) or a schema change to the
 * shared LC/LG `payments` table (a bigger, separate, riskier concern than
 * this task's scope) — flagged as a real, confirmed gap in KNOWN_ISSUES.md,
 * not silently worked around.
 *
 * Given that, "Pending" is resolved as a `gift_instances`-level concept
 * instead: a sale whose PAYMENT already succeeded but whose GIFT hasn't
 * been successfully delivered yet (`scheduled` — delivery not yet
 * attempted, or `delivery_failed` — attempted and failed). This maps
 * naturally onto rule 36's own "resend/correct delivery" action, which
 * applies to exactly these two states — a merchant's "Pending" tab is
 * precisely "things I may need to act on for delivery" - the same day
 * this task adds Delivery Correction, an
 * intentional, thematically-consistent pairing, not a coincidence:
 *   - Paid:     status NOT IN (refunded, scheduled, delivery_failed)
 *               i.e. active/delivered/partially_redeemed/redeemed/expired/
 *               cancelled — payment succeeded and the gift's delivery
 *               story is not stuck in limbo.
 *   - Pending:  status IN (scheduled, delivery_failed)
 *   - Refunded: status = refunded
 *   - All:      no status filter
 *
 * ─── Revenue / Orders summary (rule 33) ────────────────────────────────────
 * "Revenue is paid amount minus completed refunds for the selected
 * period." Since this codebase's refunds are always full-amount (never
 * partial — lg.refund.service.js:executeRefund always sets
 * refunded_amount_cents = price_paid_cents), "paid amount minus completed
 * refunds" nets out to: sum(price_paid_cents) over non-refunded instances
 * in the period. Orders = count of ALL instances in the period regardless
 * of refund status (a refunded sale still happened as an order; it just
 * doesn't count toward net revenue) — a common, defensible distinction,
 * not given explicitly by the spec. The summary is computed over the full
 * period regardless of the currently-selected status filter (matches the
 * mockup's own layout — totals sit above the filter tabs, not scoped to
 * whichever tab is active).
 *
 * "Selected period" — investigated per the brief's own instruction not to
 * over-scope: implemented as a simple optional `startDate`/`endDate`
 * query-param range (inclusive, matched against `created_at`), defaulting
 * to all-time when neither is given. Richer presets (this week/month/
 * custom picker) are a frontend/later concern, not built here.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { DELIVERY_CORRECTABLE_STATUSES, GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { REFUND_ATTEMPT_STATUS, VOUCHER_STATUS } from '../constants/voucher.js';
import { correctDelivery } from './lg.delivery.service.js';
import { deriveDeliveryStatus } from './lg.deliveryStatus.js';
import { checkRefundEligibility } from './lg.refund.service.js';
import { getCanonicalLgFinancialOverview } from './lg.financial.service.js';
import { buildSaleJourney, resolveRedemptionStatus, summarizeRefund } from './lg.saleJourney.js';
import { buildVoucherPayload, getVoucherSource } from './lg.voucher.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

export const SALES_FILTER = {
  ALL: 'all',
  PAID: 'paid',
  PENDING: 'pending',
  REFUNDED: 'refunded',
};

const PENDING_STATUSES = [GIFT_INSTANCE_STATUS.SCHEDULED, GIFT_INSTANCE_STATUS.DELIVERY_FAILED];

function applyFilter(query, filter) {
  if (filter === SALES_FILTER.PAID) return query.not('status', 'in', `(${[GIFT_INSTANCE_STATUS.REFUNDED, ...PENDING_STATUSES].join(',')})`);
  if (filter === SALES_FILTER.PENDING) return query.in('status', PENDING_STATUSES);
  if (filter === SALES_FILTER.REFUNDED) return query.eq('status', GIFT_INSTANCE_STATUS.REFUNDED);
  return query; // 'all' or unspecified
}

const SALE_LIST_FIELDS = `
  id, gift_id_public, gift_code, type, status, is_gift, buyer_email, buyer_name,
  recipient_email, recipient_name, price_paid_cents, value_cents, balance_cents,
  delivery_mode, delivered_at, delivery_attempts, refund_lock, refunded_amount_cents,
  created_at, gift:gifts(title_nl, title_en)
`;

/** A Gift from before Voucher 1.0 redeems with its gift_id_public (KNOWN_ISSUES #48), so a sale must not hand that value to the business. */
function withoutCredential({ gift_code, gift_id_public, ...sale }) {
  return { ...sale, gift_id_public: gift_code ? gift_id_public : null };
}

/**
 * The open refund of each sale on this page, for the list (KNOWN_ISSUES #57). `status` is untouched by a refund lock, so without this the row
 * only shows its delivery badge. Same summary as Sale Detail, limited to what a list row shows: reasons stay on the detail page.
 * Only locked Gifts are read, which on most pages is none.
 */
async function withOpenRefunds(sales) {
  const locked = sales.filter((sale) => sale.refund_lock);
  if (locked.length === 0) return sales.map(({ refund_lock, ...sale }) => ({ ...sale, refund: null }));

  const attempts = await rowsOf(supabaseAdmin
    .from('gift_refund_attempts')
    .select('gift_instance_id, amount_cents, status, reason, created_at, resolved_at')
    .in('gift_instance_id', locked.map((sale) => sale.id))
    .in('status', [REFUND_ATTEMPT_STATUS.PENDING, REFUND_ATTEMPT_STATUS.FAILED]));

  return sales.map(({ refund_lock, ...sale }) => {
    if (!refund_lock) return { ...sale, refund: null };
    const { state, amount_cents } = summarizeRefund({ refund_lock }, attempts.filter((a) => a.gift_instance_id === sale.id), []);
    return { ...sale, refund: { state, amount_cents } };
  });
}

/**
 * @param {string} locationId
 * @param {object} opts
 * @param {string} [opts.filter] - one of SALES_FILTER, default 'all'
 * @param {number} [opts.page]
 * @param {number} [opts.limit]
 * @param {string} [opts.startDate] - ISO date, inclusive, matched against created_at
 * @param {string} [opts.endDate] - ISO date, inclusive, matched against created_at
 */
export async function listSalesForLocation(locationId, { filter = SALES_FILTER.ALL, page = 1, limit = 20, startDate, endDate } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let listQuery = supabaseAdmin
    .from('gift_instances')
    .select(SALE_LIST_FIELDS, { count: 'exact' })
    .eq('location_id', locationId)
    .order('created_at', { ascending: false })
    .range(from, to);
  listQuery = applyFilter(listQuery, filter);
  if (startDate) listQuery = listQuery.gte('created_at', startDate);
  if (endDate) listQuery = listQuery.lte('created_at', endDate);

  const [{ data: sales, error, count }, financialMetrics] = await Promise.all([
    listQuery,
    getCanonicalLgFinancialOverview({ locationId, from: startDate, to: endDate }),
  ]);
  if (error) throw error;

  return {
    sales: await withOpenRefunds((sales ?? []).map(withoutCredential)),
    page,
    limit,
    total: count ?? 0,
    summary: {
      revenue_cents: financialMetrics.payments_received_cents,
      orders: financialMetrics.total_gifts_sold,
      ...financialMetrics,
    },
  };
}

// No personal_message, recipient_phone or gift_code: the first two are not the merchant's to read, and the code is only for the holder.
const SALE_DETAIL_FIELDS = `
  id, secure_token, type, status, refund_lock, is_gift, buyer_email, buyer_name,
  recipient_email, recipient_name,
  delivery_mode, scheduled_at, schedule_cancelled_at, delivered_at, revealed_at, recipient_email_message_id,
  delivery_attempts,
  value_cents, balance_cents, price_paid_cents, expires_at,
  refunded_amount_cents, refunded_at, created_at, location_id,
  gift:gifts(title_nl, title_en),
  payment:payments!gift_instances_payment_id_fkey(mollie_payment_id, paid_at)
`;

/** The response is this list, not the row: a column added to the select later does not reach the business by accident. */
const SALE_RESPONSE_FIELDS = [
  'id', 'secure_token', 'type', 'status', 'refund_lock', 'is_gift', 'buyer_email', 'buyer_name', 'recipient_name', 'delivery_mode', 'scheduled_at',
  'delivered_at', 'revealed_at', 'delivery_attempts', 'price_paid_cents', 'expires_at', 'refunded_amount_cents', 'refunded_at', 'created_at', 'location_id',
];

const JOURNEY_AUDIT_ACTIONS = [
  AUDIT_ACTION.REFUND_ISSUED, AUDIT_ACTION.REFUND_FAILED, AUDIT_ACTION.GIFT_EMAIL_DELIVERED, AUDIT_ACTION.GIFT_EMAIL_FAILED,
];

const rowsOf = (query) => query.then((r) => {
  if (r.error) throw r.error;
  return r.data ?? [];
});

/** Delivery on its own. deriveDeliveryStatus stops at a refund, but what happened to the email before it is still true. */
function saleDeliveryStatus(instance, audit) {
  const delivered = audit.some((a) => a.action === AUDIT_ACTION.GIFT_EMAIL_DELIVERED && a.metadata?.message_id === instance.recipient_email_message_id);
  const reached = instance.status === GIFT_INSTANCE_STATUS.REFUNDED && instance.delivered_at ? { ...instance, status: GIFT_INSTANCE_STATUS.DELIVERED } : instance;
  const status = deriveDeliveryStatus(reached);
  return status === 'accepted_by_email_provider' && delivered ? 'delivered' : status;
}

/**
 * What this viewer can really do with this Gift right now, so the page shows only actions that will work. Mirrors the two controllers' role
 * rules and correctDelivery's own checks; those stay the enforcement.
 */
function saleActions(instance, voucher, eligibility, { role, refundPermission }) {
  const mayResend = role === 'owner' || role === 'manager';
  const mayRefund = role === 'owner' || (role === 'manager' && !!refundPermission);
  const usable = voucher.status === VOUCHER_STATUS.ACTIVE || voucher.status === VOUCHER_STATUS.PARTIALLY_REDEEMED;
  return {
    can_resend: mayResend && usable && !!instance.is_gift && !!instance.recipient_email && DELIVERY_CORRECTABLE_STATUSES.includes(instance.status),
    can_refund: mayRefund && eligibility.eligible,
    // Why a viewer who may refund cannot refund this one. Null when the refund panel already says it, or the viewer has no refund rights.
    refund_unavailable: mayRefund && !eligibility.eligible && !['refund_open', 'refunded'].includes(eligibility.code) ? eligibility.code : null,
  };
}

/**
 * Sale Detail (rules 34-37, 41-42; W02 Business Gift journey). Ownership-checked by the caller (business.lg.sales.controller.js resolves
 * locationId from the route + requirePartnerAuth); this function trusts the locationId it's given.
 *
 * What the business gets:
 *   - `voucher`: the card as a non-holder sees it, from buildVoucherPayload. No Gift-code or QR, ever, and no gift_id for an older Gift
 *     whose id is its code. Same rule as the sender's view.
 *   - `timeline`, `refund`, `redemption_status`, `delivery_status`: lg.saleJourney.js. Delivery, redemption and refund stay three facts.
 *   - `actions`: see saleActions.
 *
 * What it does not get: the private Gift message, the recipient's phone number, the raw delivery error, provider ids, or (below Owner/Manager,
 * who correct delivery) the recipient's email address.
 *
 * Rule 34/35 — "remaining balance" is OMITTED (not zeroed) for an Offer gift: `balance_cents`/`value_cents` are absent from the returned
 * object when type !== 'value', so the frontend can't accidentally render a stray "€0.00 remaining" for an Offer.
 *
 * Rule 41 — secure-link copying: `secure_token` stays in this response; the frontend builds the same reveal URL the Gift email uses. The link is
 * a bearer credential for the recipient's page (KNOWN_ISSUES #54), kept because the W02 spec keeps this action.
 *
 * @param {string} instanceId
 * @param {string} locationId
 * @param {{role: string, refundPermission?: boolean}} viewer - from req.partner
 */
export async function getSaleDetailForLocation(instanceId, locationId, viewer = {}) {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select(SALE_DETAIL_FIELDS)
    .eq('id', instanceId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  if (!instance) return null;

  // Pre-launch 50-point check #26: each read unwraps inside its own promise, so a failed read throws here and is never an empty history.
  const [redemptions, deliveryAttempts, refundAttempts, audit, voucherSource, eligibility] = await Promise.all([
    rowsOf(supabaseAdmin
      .from('gift_redemptions')
      .select('id, amount_cents, balance_before_cents, balance_after_cents, result, reject_reason, device, redeemed_at')
      .eq('gift_instance_id', instanceId)
      .order('redeemed_at', { ascending: false })),
    rowsOf(supabaseAdmin
      .from('gift_delivery_attempts')
      .select('id, status, created_at')
      .eq('gift_instance_id', instanceId)
      .order('created_at', { ascending: false })),
    rowsOf(supabaseAdmin
      .from('gift_refund_attempts')
      .select('id, amount_cents, status, reason, resolved_by, created_at, resolved_at')
      .eq('gift_instance_id', instanceId)
      .order('created_at', { ascending: false })),
    rowsOf(supabaseAdmin
      .from('audit_events')
      .select('action, reason, metadata, created_at')
      .eq('entity_type', ENTITY_TYPE.GIFT_INSTANCE)
      .eq('entity_id', instanceId)
      .in('action', JOURNEY_AUDIT_ACTIONS)),
    getVoucherSource(instanceId),
    checkRefundEligibility({ ...instance }),
  ]);

  const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: false });
  const isValue = instance.type === 'value';
  const mayCorrectDelivery = viewer.role === 'owner' || viewer.role === 'manager';

  return {
    ...Object.fromEntries(SALE_RESPONSE_FIELDS.map((field) => [field, instance[field] ?? null])),
    gift: { title_nl: instance.gift?.title_nl ?? null, title_en: instance.gift?.title_en ?? null },
    // Rule 34/35 — present only for Value; genuinely absent (not null/0) for Offer.
    ...(isValue ? { value_cents: instance.value_cents, balance_cents: instance.balance_cents } : {}),
    ...(mayCorrectDelivery ? { recipient_email: instance.recipient_email ?? null } : {}),
    voucher,
    gift_id: voucher.gift_id,
    redemptions,
    timeline: buildSaleJourney({ instance, redemptions, deliveryAttempts, refundAttempts, audit, voucherStatus: voucher.status }),
    refund: summarizeRefund(instance, refundAttempts, audit),
    redemption_status: resolveRedemptionStatus(instance, redemptions),
    delivery_status: saleDeliveryStatus(instance, audit),
    refund_eligible: eligibility.eligible,
    actions: saleActions(instance, voucher, eligibility, viewer),
  };
}

/**
 * @param {string} instanceId
 * @param {string} locationId - from the route param; the instance must belong to it
 * @param {object} actor - { actorId, actorType }
 * @param {string|null} [recipientEmail] - new address, if correcting (rule 38)
 */
export async function correctDeliveryForLocation(instanceId, locationId, actor, recipientEmail) {
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, location_id')
    .eq('id', instanceId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!instance) throw serviceError('not_found', 'Gift instance not found', 404);

  return correctDelivery(instanceId, {
    recipientEmail,
    actorId: actor.actorId,
    actorType: actor.actorType,
  });
}
