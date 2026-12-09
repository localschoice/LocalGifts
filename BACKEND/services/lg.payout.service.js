/**
 * services/lg.payout.service.js
 *
 * Pre-launch QA fix (point 27, "Complete money flow") — the LocalGifts
 * equivalent of services/payout.service.js, following that file's own
 * proven structure (shared by business + admin, single source of truth
 * for "what's payable"). See migration 157_lg_payouts.sql for the real,
 * disclosed schema differences from the LC model.
 *
 * Bank details (`partner_payout_details`/`partner_payout_agreements`) are
 * NOT duplicated here — reused directly from services/payout.service.js,
 * since a business's bank account is one real account regardless of which
 * product (LC orders or LG Gifts) is being paid out.
 *
 * Qualifying event: real, successfully-redeemed value, per
 * `gift_redemptions` — NOT on purchase, and (real client correction,
 * 2026-09-29, superseding the original 2026-09-23 project-owner decision
 * below) no longer gated on the instance's ENTIRE balance being drained
 * either. "All so far redeemed amount must be payable, not only fully
 * redeemed" — a `partially_redeemed` Value gift's already-consumed portion
 * qualifies immediately; only its still-outstanding balance does not.
 * getQualifyingGiftInstancesForPartner's own doc comment has the full
 * per-instance remainder logic.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { LG_COMMISSION_PERCENT } from '../constants/lgPayouts.js';
import { getCanonicalLgFinancialOverview } from './lg.financial.service.js';
import { fetchAllRows, fetchAllRowsIn } from '../lib/supabasePaging.js';
import { connectPaidInstanceIds } from './connectPaidGifts.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * All of a partner's location ids — shared helper, same pattern
 * payout.service.js:getQualifyingOrdersForPartner uses.
 */
async function getPartnerLocationIds(partnerId) {
  const { data, error } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
  if (error) throw error;
  return (data ?? []).map((l) => l.id);
}

/**
 * Gift instances with real redeemed-but-not-yet-batched money owed to this
 * partner — each row's `amount_cents` is that REMAINDER (redeemed so far,
 * minus whatever's already been locked into an earlier batch for that same
 * instance), not the instance's full purchase price. Feeds
 * createLgPayoutBatch directly (admin.lgPayouts.service.js), so what gets
 * batched is always exactly this remainder — never the full price, never a
 * double-count of an already-batched slice.
 *
 * Direct client correction (2026-09-29): "All so far redeemed amount must
 * be payable, not only fully redeemed." Previously scoped to
 * status='redeemed' only (the instance's ENTIRE balance drained) — now any
 * instance with real, successfully-redeemed value not yet batched
 * qualifies, including a `partially_redeemed` Value gift. An instance can
 * now legitimately appear here again LATER too, once more of its balance
 * is redeemed after an earlier batch already covered the first slice — see
 * migration 159, which relaxed the old UNIQUE(gift_instance_id) "at most
 * one batch, ever" constraint that assumed otherwise.
 */
export async function getQualifyingGiftInstancesForPartner(partnerId) {
  const locationIds = await getPartnerLocationIds(partnerId);
  if (!locationIds.length) return [];

  const [instances, redemptions] = await Promise.all([
    fetchAllRows(() => supabaseAdmin
      .from('gift_instances')
      .select('id, location_id, gift_id_public, price_paid_cents, buyer_email, recipient_email, updated_at, gift:gifts(title_nl, title_en)')
      .in('location_id', locationIds)),
    fetchAllRows(() => supabaseAdmin
      .from('gift_redemptions')
      .select('id, gift_instance_id, amount_cents, gift_instance:gift_instances(price_paid_cents, value_cents)')
      .eq('result', 'success')
      .in('location_id', locationIds)),
  ]);
  // Oldest first: lg.payoutRequest.service.js allocates in this order.
  instances.sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at));

  // Only instances with a redemption can owe anything, and batch rows for any other instance change nothing below.
  const batchedRows = await fetchAllRowsIn('gift_instance_id', redemptions.map((r) => r.gift_instance_id), () => supabaseAdmin
    .from('lg_payout_batch_gift_instances')
    .select('id, gift_instance_id, amount_cents'));

  // Same per-instance sums getCanonicalLgFinancialOverview uses — must
  // never drift from what Admin/Business are shown as payable.
  const redeemedByInstance = new Map();
  for (const r of redemptions) {
    const amount = (r.amount_cents != null && r.amount_cents > 0)
      ? r.amount_cents
      : (r.gift_instance?.price_paid_cents ?? r.gift_instance?.value_cents ?? 0);
    redeemedByInstance.set(r.gift_instance_id, (redeemedByInstance.get(r.gift_instance_id) ?? 0) + amount);
  }
  const batchedByInstance = new Map();
  for (const b of batchedRows) {
    batchedByInstance.set(b.gift_instance_id, (batchedByInstance.get(b.gift_instance_id) ?? 0) + (b.amount_cents ?? 0));
  }

  // Mollie Connect: paid straight to the business, so never part of a LocalGifts payout.
  const connectPaid = await connectPaidInstanceIds([...redeemedByInstance.keys()]);
  const result = [];
  for (const instance of instances) {
    if (connectPaid.has(instance.id)) continue;
    const redeemedTotal = redeemedByInstance.get(instance.id) ?? 0;
    const alreadyBatched = batchedByInstance.get(instance.id) ?? 0;
    const remainder = redeemedTotal - alreadyBatched;
    if (remainder > 0) result.push({ ...instance, amount_cents: remainder });
  }
  return result;
}

/**
 * Delivered/active/scheduled/partially-redeemed gift_instances — sold, but
 * not yet fully redeemed, so not yet payable. Direct answer to the real,
 * explicit product requirement: "business should clearly see which gifts
 * are still not redeemed so they know why they can't request payout."
 */
export async function getUnredeemedGiftInstancesForPartner(partnerId) {
  const locationIds = await getPartnerLocationIds(partnerId);
  if (!locationIds.length) return [];

  const rows = await fetchAllRows(() => supabaseAdmin
    .from('gift_instances')
    .select('id, location_id, gift_id_public, price_paid_cents, balance_cents, value_cents, status, delivered_at, expires_at, gift:gifts(title_nl, title_en)')
    .in('location_id', locationIds)
    .in('status', [
      GIFT_INSTANCE_STATUS.ACTIVE,
      GIFT_INSTANCE_STATUS.SCHEDULED,
      GIFT_INSTANCE_STATUS.DELIVERED,
      GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
    ]));
  // Mollie Connect: these were paid straight to the business and never wait for a LocalGifts payout.
  const connectPaid = await connectPaidInstanceIds(rows.map((r) => r.id));
  // Newest delivery first, never-delivered last.
  return rows.filter((r) => !connectPaid.has(r.id)).sort((a, b) => (b.delivered_at ? new Date(b.delivered_at) : 0) - (a.delivered_at ? new Date(a.delivered_at) : 0));
}

/**
 * Pure calculation, no I/O — kept only as a defensive cross-check / for any
 * caller that already has an in-memory instance list. Mirrors
 * payout.service.js:computePayoutFigures in shape, but the REAL numbers
 * shown to Admin/Business and written onto a payout batch always come from
 * getCanonicalLgFinancialOverview's payable_gross/commission/net pillars
 * (Critical Blocker #1) — this function must never be the sole source for
 * a figure that's also displayed elsewhere, or the two could drift apart
 * the moment LG_COMMISSION_PERCENT changes from its current 0.
 */
export function computeLgPayoutFigures(instances) {
  // `amount_cents` (the real, redeemed-so-far remainder — see
  // getQualifyingGiftInstancesForPartner) takes priority when present;
  // falls back to `price_paid_cents` only for a caller passing plain
  // gift_instance rows that were never run through that function.
  const grossCents = instances.reduce((sum, i) => sum + (i.amount_cents ?? i.price_paid_cents ?? 0), 0);
  const commissionCents = Math.round((grossCents * LG_COMMISSION_PERCENT) / 100);
  const payableCents = grossCents - commissionCents;
  return { gross_cents: grossCents, commission_cents: commissionCents, payable_cents: payableCents };
}

/**
 * Financial integrity fix (Critical Blocker #1): gross/commission/payable
 * here are now read directly from getCanonicalLgFinancialOverview's payable
 * pillar (partner-scoped, same status+not-yet-batched filter as
 * getQualifyingGiftInstancesForPartner below) instead of being recomputed
 * independently — so "what Business/Admin dashboards show as payable" and
 * "what this partner is about to be paid" can never disagree.
 */
export async function getUpcomingLgPayableForPartner(partnerId) {
  const [instances, metrics] = await Promise.all([
    getQualifyingGiftInstancesForPartner(partnerId),
    getCanonicalLgFinancialOverview({ partnerId }),
  ]);
  return {
    gross_cents: metrics.payable_gross_cents,
    commission_cents: metrics.payable_commission_cents,
    payable_cents: metrics.payable_cents,
    gift_count: instances.length,
  };
}

export async function getLgPayoutBatchHistoryForPartner(partnerId) {
  const rows = await fetchAllRows(() => supabaseAdmin
    .from('lg_payout_batches')
    .select('*')
    .eq('partner_id', partnerId));
  return rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/**
 * LG equivalent of services/order.service.js:getFinanceSummaryForLocation
 * — the "Overview" tab data (gross/refunded/net + transaction list). Scoped
 * to ONE location (matches the LC page's own per-location selector), not
 * partner-wide like the payout functions above (those are partner-wide
 * because a payout batch pays the whole business, not one location).
 *
 * Financial integrity fix (Critical Blocker #1): added value_redeemed_cents
 * queried directly from gift_redemptions (the authoritative redemption log),
 * not inferred from gift_instance status. Also fixed gross_cents labelling:
 * previously returned as gross_cents but labelled "Gross order value" in admin
 * UI — now clearly separated:
 *   - payments_received_cents: SUM(price_paid_cents) for non-refunded instances
 *   - refunded_cents: SUM(refunded_amount_cents) for refunded instances
 *   - value_redeemed_cents: SUM(amount_cents) from successful gift_redemptions
 *   - net_payable_cents: payments_received_cents - refunded_cents (unchanged math)
 *
 * gross_cents kept as alias of payments_received_cents for backward compat
 * with the existing admin Business Finance page that reads this field.
 *
 * "Refunded" here counts gift_instances with status='refunded' — real
 * money that came in and went back out, same concept as an LC order
 * refund, just sourced from gift_instances.refunded_amount_cents instead
 * of orders.refunded_amount_cents.
 */
export async function getLgFinanceSummaryForLocation(locationId, partnerId, { from, to } = {}) {
  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations').select('id, partner_id').eq('id', locationId).maybeSingle();
  if (locationError) throw locationError;
  if (!location || location.partner_id !== partnerId) throw serviceError('location_not_found', 'Location not found', 404);

  const instanceQuery = () => {
    let query = supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, status, price_paid_cents, refunded_amount_cents, refunded_at, delivered_at, created_at, gift:gifts(title_nl, title_en)')
      .eq('location_id', locationId);
    if (from) query = query.gte('created_at', from);
    if (to) query = query.lte('created_at', to);
    return query;
  };

  const [metrics, instances] = await Promise.all([
    getCanonicalLgFinancialOverview({ locationId, from, to }),
    fetchAllRows(instanceQuery),
  ]);
  const transactions = [];
  const refunds = [];

  for (const row of instances) {
    const gross = row.price_paid_cents ?? 0;
    // Gifts issued since Voucher 1.0 already carry the prefix in their id.
    const reference = row.gift_id_public.startsWith('LG-') ? `#${row.gift_id_public}` : `#LG-${row.gift_id_public}`;

    transactions.push({
      id: `${row.id}-sale`,
      gift_instance_id: row.id,
      date: row.created_at,
      reference,
      type: 'gift',
      status: row.status,
      gross_cents: gross,
      cost_cents: 0,
      net_cents: gross,
    });

    if (row.refunded_at) {
      const refundedAmount = row.refunded_amount_cents ?? 0;
      const refundEntry = {
        id: `${row.id}-refund`,
        gift_instance_id: row.id,
        date: row.refunded_at,
        reference,
        type: 'refund',
        status: row.status,
        gross_cents: -refundedAmount,
        cost_cents: 0,
        net_cents: -refundedAmount,
      };
      transactions.push(refundEntry);
      refunds.push(refundEntry);
    }
  }

  transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
  refunds.sort((a, b) => new Date(b.date) - new Date(a.date));

  return {
    summary: {
      ...metrics,
      gross_cents: metrics.payments_received_cents,
      net_payable_cents: metrics.payable_cents,
    },
    cost_structure: { commission_cents: 0 },
    transactions,
    refunds,
  };
}


export { serviceError };
