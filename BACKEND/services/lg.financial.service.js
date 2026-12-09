/**
 * services/lg.financial.service.js
 *
 * CRITICAL FINANCIAL INTEGRITY SERVICE (Critical Blocker #1)
 *
 * Single, authoritative source of truth for all LocalGifts financial calculations.
 * Used identically by Admin and Business across all dashboards, summaries, and reports.
 *
 * There must be one consistent source of truth:
 * Payment → Gift balance → Redemption(s) → Payable → Payout
 *
 * Four Pillars (Clearly Separated):
 * 1. Payments received: Real money paid by customers for non-refunded/non-cancelled gifts
 * 2. Value redeemed: Real value consumed at venues via successful redemptions (both Value & Offer gifts)
 * 3. Payable: Money ready for payout — every cent of ALREADY-REDEEMED value
 *    (partial or full) not yet locked into a payout batch. Real client
 *    correction, 2026-09-29: this used to only count a gift_instance once
 *    its ENTIRE balance was redeemed (status='redeemed'), so a Value gift
 *    genuinely half-consumed at the venue showed €0 payable for that
 *    instance — silently withholding money the business had already earned.
 *    Direct client instruction: "All so far redeemed amount must be
 *    payable, not only fully redeemed" / "Consumed at venue must equal
 *    amount payable" — Payable now tracks the SAME `gift_redemptions` log
 *    Value Redeemed does, per instance, minus whatever has already been
 *    locked into any batch for that instance (see payableGrossCents below).
 * 4. Payouts completed: Money physically transferred to partner (paid batches)
 *
 * Supporting Metrics:
 * - refunded_cents: Total money refunded back to customers
 * - pending_payout_cents: Money locked into pending (not yet paid) payout batches
 * - outstanding_balance_cents: Unredeemed balance remaining on active gifts
 * - gifts_sold: Total count of gift instances sold
 * - active_gifts: Count of non-refunded, non-cancelled instances
 * - redeemed_gifts_count: Count of fully redeemed gift instances
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { LG_COMMISSION_PERCENT } from '../constants/lgPayouts.js';
import { fetchAllRows, fetchAllRowsIn } from '../lib/supabasePaging.js';
import { connectPaidInstanceIds } from './connectPaidGifts.service.js';

const NON_REVENUE_STATUSES = [GIFT_INSTANCE_STATUS.REFUNDED, GIFT_INSTANCE_STATUS.CANCELLED];

/**
 * Returns canonical financial metrics for:
 * - A single location (pass { locationId })
 * - A partner across all their locations (pass { partnerId })
 * - Platform-wide (pass no locationId or partnerId)
 *
 * Optional date range filters:
 * - from: ISO date string
 * - to: ISO date string
 */
export async function getCanonicalLgFinancialOverview({ locationId, partnerId, from, to } = {}) {
  // Resolve location IDs if partnerId was passed
  let targetLocationIds = null;
  if (locationId) {
    targetLocationIds = [locationId];
  } else if (partnerId) {
    const { data: locRows, error: locErr } = await supabaseAdmin
      .from('locations')
      .select('id')
      .eq('partner_id', partnerId);
    if (locErr) throw locErr;
    targetLocationIds = (locRows ?? []).map((l) => l.id);
    if (targetLocationIds.length === 0) {
      return emptyMetrics();
    }
  }

  // Every read below goes through fetchAllRows: these figures decide what a payout batch pays, so they cannot stop at the API row limit.
  // 1. Gift instances query
  const instanceQuery = () => {
    let query = supabaseAdmin
      .from('gift_instances')
      .select('id, location_id, type, status, price_paid_cents, value_cents, balance_cents, refunded_amount_cents, created_at, updated_at');
    if (targetLocationIds) query = query.in('location_id', targetLocationIds);
    if (from) query = query.gte('created_at', from);
    if (to) query = query.lte('created_at', to);
    return query;
  };

  // 2. Successful redemptions query (with join to get offer gift price_paid_cents)
  const redemptionQuery = () => {
    let query = supabaseAdmin
      .from('gift_redemptions')
      .select(`
        id,
        gift_instance_id,
        location_id,
        amount_cents,
        redeemed_at,
        result,
        gift_instance:gift_instances(id, price_paid_cents, value_cents, type)
      `)
      .eq('result', 'success');
    if (targetLocationIds) query = query.in('location_id', targetLocationIds);
    if (from) query = query.gte('redeemed_at', from);
    if (to) query = query.lte('redeemed_at', to);
    return query;
  };

  // 3. Batched gift instances with their batch status
  const batchInstancesQuery = () => supabaseAdmin
    .from('lg_payout_batch_gift_instances')
    .select(`
      id,
      gift_instance_id,
      amount_cents,
      batch:lg_payout_batches!inner(id, partner_id, status, paid_at, payable_cents)
    `);

  // Review-doc item 6 ("LG Card") — successful card redemptions AT this
  // partner's locations, and which of THOSE specific redemption rows have
  // already been batched. See migration 167's own doc comment for why this
  // is batched per redemption EVENT, not per card (unlike gift_instances).
  const cardRedemptionQuery = () => {
    let query = supabaseAdmin
      .from('lg_card_redemptions')
      .select('id, location_id, amount_cents, redeemed_at, result')
      .eq('result', 'success');
    if (targetLocationIds) query = query.in('location_id', targetLocationIds);
    if (from) query = query.gte('redeemed_at', from);
    if (to) query = query.lte('redeemed_at', to);
    return query;
  };

  const batchCardRedemptionsQuery = () => supabaseAdmin
    .from('lg_payout_batch_card_redemptions')
    .select(`
      id,
      lg_card_redemption_id,
      amount_cents,
      batch:lg_payout_batches!inner(id, partner_id, status, paid_at)
    `);

  const [instances, redemptions, cardRedemptions] = await Promise.all([
    fetchAllRows(instanceQuery),
    fetchAllRows(redemptionQuery),
    fetchAllRows(cardRedemptionQuery),
  ]);

  // A scoped call only ever uses batch rows of these instances and redemptions (see the filters below), so it reads just those. The
  // platform-wide call reads the whole table, as it always did.
  const [batchInstances, batchCardRedemptions] = await Promise.all([
    targetLocationIds ? fetchAllRowsIn('gift_instance_id', instances.map((i) => i.id), batchInstancesQuery) : fetchAllRows(batchInstancesQuery),
    targetLocationIds ? fetchAllRowsIn('lg_card_redemption_id', cardRedemptions.map((r) => r.id), batchCardRedemptionsQuery) : fetchAllRows(batchCardRedemptionsQuery),
  ]);

  // Build maps of batch instances
  const instanceIdSet = new Set(instances.map((i) => i.id));
  const relevantBatchInstances = targetLocationIds
    ? batchInstances.filter((b) => instanceIdSet.has(b.gift_instance_id))
    : batchInstances;

  const paidBatchedRows = relevantBatchInstances.filter((b) => b.batch?.status === 'paid');
  const pendingBatchedRows = relevantBatchInstances.filter((b) => b.batch?.status === 'pending');

  // Real client correction (2026-09-29): an instance can now be batched
  // more than once over its lifetime (one batch per newly-redeemed
  // increment — see migration 159, which relaxed the old
  // UNIQUE(gift_instance_id) "at most one batch, ever" constraint), so
  // "already accounted for" must SUM every batch entry for that instance
  // (pending or paid — either way it's already been locked in and must not
  // reappear as fresh payable), not just check whether any entry exists.
  const batchedAmountByInstance = new Map();
  for (const b of relevantBatchInstances) {
    batchedAmountByInstance.set(b.gift_instance_id, (batchedAmountByInstance.get(b.gift_instance_id) ?? 0) + (b.amount_cents ?? 0));
  }

  // ── Pillar 1: Payments received ───────────────────────────────────────────
  // Non-refunded, non-cancelled instances represent real money received and kept.
  const paymentsReceivedCents = instances
    .filter((i) => !NON_REVENUE_STATUSES.includes(i.status))
    .reduce((sum, i) => sum + (i.price_paid_cents ?? 0), 0);

  const refundedCents = instances
    .filter((i) => i.status === GIFT_INSTANCE_STATUS.REFUNDED)
    .reduce((sum, i) => sum + (i.refunded_amount_cents ?? i.price_paid_cents ?? 0), 0);

  // ── Pillar 2: Value redeemed ──────────────────────────────────────────────
  // Authoritative log from gift_redemptions WHERE result = 'success'.
  // For Value gifts: amount_cents is the redeemed portion (may be a partial
  // slice of the gift's total balance).
  // For Offer gifts: amount_cents may be null in legacy rows, in which case we take
  // the purchase value (price_paid_cents) of the offer gift.
  //
  // Also built per-instance here (not just the running total) — Payable
  // (Pillar 3, below) needs to know exactly how much EACH instance has had
  // redeemed so far, since that's now the same number "Consumed at venue"
  // reports, per direct client instruction.
  const redeemedAmountByInstance = new Map();
  let valueRedeemedCents = 0;
  for (const r of redemptions) {
    const amount = (r.amount_cents != null && r.amount_cents > 0)
      ? r.amount_cents
      : (r.gift_instance?.price_paid_cents ?? r.gift_instance?.value_cents ?? 0);
    valueRedeemedCents += amount;
    redeemedAmountByInstance.set(r.gift_instance_id, (redeemedAmountByInstance.get(r.gift_instance_id) ?? 0) + amount);
  }

  // ── Review-doc item 6 ("LG Card") — card redemptions fold into the SAME
  // value-redeemed/payable pillars below (one payout per partner covers
  // both gift and card money), tracked per REDEMPTION ROW, not per card —
  // see migration 167's own doc comment for why. There is no card
  // equivalent of Pillar 1 (payments received) — a business never "sells"
  // an LG Card, only redeems value from one at their counter. ────────────
  // Same scoping pattern as relevantBatchInstances below — batchCardRedemptionsQuery
  // isn't location-filtered at the DB level (the join table has no
  // location_id of its own), so scope it client-side to just the
  // redemption rows already confirmed to be at this partner's locations.
  const cardRedemptionIdSet = new Set(cardRedemptions.map((r) => r.id));
  const relevantBatchCardRedemptions = batchCardRedemptions.filter((b) => cardRedemptionIdSet.has(b.lg_card_redemption_id));

  const batchedAmountByCardRedemption = new Map();
  for (const b of relevantBatchCardRedemptions) {
    batchedAmountByCardRedemption.set(b.lg_card_redemption_id, b.amount_cents ?? 0);
  }
  let cardValueRedeemedCents = 0;
  let cardPayableGrossCents = 0;
  for (const r of cardRedemptions) {
    const amount = r.amount_cents ?? 0;
    cardValueRedeemedCents += amount;
    if (!batchedAmountByCardRedemption.has(r.id)) cardPayableGrossCents += amount;
  }
  valueRedeemedCents += cardValueRedeemedCents;

  // ── Pillar 3: Payable ─────────────────────────────────────────────────────
  // Direct client correction (2026-09-29): "All so far redeemed amount must
  // be payable, not only fully redeemed" / "Consumed at venue must equal
  // amount payable." Payable is now EVERY already-redeemed cent (Pillar 2,
  // per instance — partial or full) minus whatever's already been locked
  // into a batch for that same instance, summed across instances — not
  // gated on the instance's overall status reaching 'redeemed' at all. A
  // Value gift half-consumed at the venue is now half-payable immediately,
  // not withheld until the customer spends the rest (which may never
  // happen before expiry).
  //
  // This is the SAME formula (gross of the qualifying remainder, minus
  // LG_COMMISSION_PERCENT) that services/lg.payout.service.js's own
  // computeLgPayoutFigures/getQualifyingGiftInstancesForPartner use to
  // build a real payout batch — both derive from this one
  // constant/pillar so "what Admin/Business see as payable" and "what an
  // Admin-created payout batch actually pays" can never drift apart, even
  // if LG_COMMISSION_PERCENT is ever changed from its current 0.
  // Mollie Connect: a Gift paid on the business's own Mollie account was already received by the business; never payable here.
  const connectPaid = await connectPaidInstanceIds([...redeemedAmountByInstance.keys()]);
  let payableGrossCents = 0;
  for (const [instanceId, redeemedTotal] of redeemedAmountByInstance.entries()) {
    if (connectPaid.has(instanceId)) continue;
    const alreadyBatched = batchedAmountByInstance.get(instanceId) ?? 0;
    const remainder = redeemedTotal - alreadyBatched;
    if (remainder > 0) payableGrossCents += remainder;
  }
  // Review-doc item 6 ("LG Card") — card payable folds in here too (already
  // computed above as "not yet batched" per redemption row, no remainder
  // math needed for cards — see migration 167's doc comment).
  payableGrossCents += cardPayableGrossCents;
  const payableCommissionCents = Math.round((payableGrossCents * LG_COMMISSION_PERCENT) / 100);
  const payableCents = payableGrossCents - payableCommissionCents;

  // In-flight payout (in pending batch awaiting bank transfer) — now also
  // covers pending card-redemption batch rows, same partner-wide batch.
  const pendingCardBatchedRows = relevantBatchCardRedemptions.filter((b) => b.batch?.status === 'pending');
  const pendingPayoutCents = pendingBatchedRows.reduce((sum, b) => sum + (b.amount_cents ?? 0), 0)
    + pendingCardBatchedRows.reduce((sum, b) => sum + (b.amount_cents ?? 0), 0);

  // ── Pillar 4: Payouts completed ───────────────────────────────────────────
  // Money physically transferred to partners (batches with status='paid') —
  // now also covers paid card-redemption batch rows.
  const paidCardBatchedRows = relevantBatchCardRedemptions.filter((b) => b.batch?.status === 'paid');
  const payoutsCompletedCents = paidBatchedRows.reduce((sum, b) => sum + (b.amount_cents ?? 0), 0)
    + paidCardBatchedRows.reduce((sum, b) => sum + (b.amount_cents ?? 0), 0);

  // ── Gift balance / Outstanding ────────────────────────────────────────────
  // Unredeemed balance remaining on active/scheduled/delivered/partially_redeemed gifts
  const outstandingBalanceCents = instances
    .filter((i) => [
      GIFT_INSTANCE_STATUS.ACTIVE,
      GIFT_INSTANCE_STATUS.SCHEDULED,
      GIFT_INSTANCE_STATUS.DELIVERED,
      GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
    ].includes(i.status))
    .reduce((sum, i) => {
      if (i.type === 'value') {
        return sum + (i.balance_cents ?? i.value_cents ?? i.price_paid_cents ?? 0);
      }
      return sum + (i.price_paid_cents ?? 0);
    }, 0);

  const totalGiftsSold = instances.length;
  const activeGiftsCount = instances.filter((i) => !NON_REVENUE_STATUSES.includes(i.status)).length;
  const redeemedGiftsCount = instances.filter((i) => i.status === GIFT_INSTANCE_STATUS.REDEEMED).length;

  return {
    // Four canonical financial pillars
    payments_received_cents: paymentsReceivedCents,
    value_redeemed_cents: valueRedeemedCents,
    payable_cents: payableCents,
    payouts_completed_cents: payoutsCompletedCents,

    // Breakdown of the Payable pillar (pre/post commission) — reused as-is
    // by lg.payout.service.js so a payout batch is built from these exact
    // numbers, never a second calculation.
    payable_gross_cents: payableGrossCents,
    payable_commission_cents: payableCommissionCents,

    // Supporting & audit metrics
    refunded_cents: refundedCents,
    pending_payout_cents: pendingPayoutCents,
    outstanding_balance_cents: outstandingBalanceCents,
    total_sales_cents: paymentsReceivedCents, // backward compat alias
    total_gifts_sold: totalGiftsSold,
    active_gifts_count: activeGiftsCount,
    redeemed_gifts_count: redeemedGiftsCount,
    net_payable_cents: payableCents, // backward compat alias (true payable)
  };
}

function emptyMetrics() {
  return {
    payments_received_cents: 0,
    value_redeemed_cents: 0,
    payable_cents: 0,
    payouts_completed_cents: 0,
    payable_gross_cents: 0,
    payable_commission_cents: 0,
    refunded_cents: 0,
    pending_payout_cents: 0,
    outstanding_balance_cents: 0,
    total_sales_cents: 0,
    total_gifts_sold: 0,
    active_gifts_count: 0,
    redeemed_gifts_count: 0,
    net_payable_cents: 0,
  };
}
