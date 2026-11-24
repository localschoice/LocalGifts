/**
 * services/payout.service.js
 *
 * Vendor Manual Payout — data layer shared by both the Business OS side
 * (a partner's own payout details/upcoming amount/history) and the Admin
 * side (admin.payouts.service.js, which reuses getQualifyingOrdersForPartner
 * and computePayoutFigures so the vendor-facing and admin-facing numbers can
 * never drift apart).
 *
 * Exports:
 *   getPayoutDetails()             — a partner's bank details (or null = missing)
 *   upsertPayoutDetails()          — create/edit bank details + record a new terms agreement
 *   getPayoutAgreementHistory()    — every terms agreement a partner has made
 *   getQualifyingOrdersForPartner()— completed, non-refunded, not-yet-batched orders
 *   computePayoutFigures()         — pure gross/fee/commission/clawback → payable calc
 *   getUpcomingPayableForPartner() — read-only "amount owed right now" for a partner
 *   getPayoutBatchHistoryForPartner() — a partner's past batches
 *   recordClawback()               — called from order.service.js when an already-
 *                                     batched order gets refunded (late refund)
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { ORDER_STATUS } from '../constants/orders.js';
import { LC_COMMISSION_PERCENT, PAYOUT_TERMS_VERSION, PAYOUT_TERMS_TEXT } from '../constants/payouts.js';
import { isValidIban } from '../lib/iban.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

// ---------- Bank details ----------

export async function getPayoutDetails(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_payout_details')
    .select('id, partner_id, account_holder_name, iban, bank_name, verification_status, admin_note, verified_at, created_at, updated_at')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Creates or edits a partner's bank details. Editing ALWAYS resets
 * verification_status back to pending_review (even if the values didn't
 * actually change) and ALWAYS inserts a fresh partner_payout_agreements row
 * — every agreement is kept, never overwritten, per the audit-trail
 * requirement. Requires agreeToTerms === true on every call, not just the
 * first.
 */
export async function upsertPayoutDetails(partnerId, profileId, { accountHolderName, iban, bankName, agreeToTerms }) {
  if (agreeToTerms !== true) {
    throw serviceError('terms_not_agreed', 'You must agree to the payout terms', 400);
  }
  // Critical Blocker #2 — "Require... valid IBAN," not just a non-empty
  // string. Real mod-97 checksum (lib/iban.js), the same check a bank/PSP
  // would apply — a typo'd IBAN is rejected here, not discovered later when
  // a real payout batch tries to pay it out.
  if (!isValidIban(iban)) {
    throw serviceError('invalid_iban', 'Please enter a valid IBAN.', 400);
  }

  const payload = {
    partner_id: partnerId,
    account_holder_name: accountHolderName.trim(),
    iban: iban.trim().toUpperCase(),
    bank_name: bankName.trim(),
    verification_status: 'pending_review',
    verified_by: null,
    verified_at: null,
    // Critical Blocker #2 — a fresh submission is the business's real
    // response to a prior rejection (if any); the old admin note is now
    // stale (its own status just flipped back to 'pending_review' too), so
    // it's cleared here rather than left to linger under a badge that no
    // longer says "rejected" — same "clear the note on real resubmission"
    // rule `submitForReview` already applies to `changes_requested_note`.
    admin_note: null,
    updated_at: new Date().toISOString(),
  };

  const { data: details, error } = await supabaseAdmin
    .from('partner_payout_details')
    .upsert(payload, { onConflict: 'partner_id' })
    .select('id, partner_id, account_holder_name, iban, bank_name, verification_status, admin_note, verified_at, created_at, updated_at')
    .single();
  if (error) throw error;

  const { data: agreement, error: agreementError } = await supabaseAdmin
    .from('partner_payout_agreements')
    .insert({
      partner_id: partnerId,
      profile_id: profileId,
      terms_version: PAYOUT_TERMS_VERSION,
      terms_text: PAYOUT_TERMS_TEXT,
    })
    .select('id, terms_version, terms_text, agreed_at')
    .single();
  if (agreementError) throw agreementError;

  return { details, agreement };
}

export async function getPayoutAgreementHistory(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_payout_agreements')
    .select('id, terms_version, terms_text, agreed_at, profile_id')
    .eq('partner_id', partnerId)
    .order('agreed_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// ---------- Payable calculation ----------

/**
 * Orders that are payable right now: completed, not refunded, actually
 * paid, and not already locked into a batch. This is the single source of
 * truth for "payable" — reused unchanged by the vendor's read-only
 * "upcoming payable" figure AND by admin.payouts.service.js#createPayoutBatch,
 * so the two sides can never disagree on the number.
 */
export async function getQualifyingOrdersForPartner(partnerId) {
  const { data: locations, error: locationsError } = await supabaseAdmin
    .from('locations')
    .select('id')
    .eq('partner_id', partnerId);
  if (locationsError) throw locationsError;

  const locationIds = (locations ?? []).map((l) => l.id);
  if (!locationIds.length) return [];

  const { data: orders, error: ordersError } = await supabaseAdmin
    .from('orders')
    .select('id, location_id, amount_cents, processing_fee_cents, paid_at')
    .in('location_id', locationIds)
    .eq('status', ORDER_STATUS.COMPLETED)
    .eq('refunded_amount_cents', 0)
    .not('paid_at', 'is', null)
    .order('paid_at', { ascending: true });
  if (ordersError) throw ordersError;

  // Exclude orders already locked into a batch. The table is small relative
  // to orders and order_id is globally unique there (see migration 110), so
  // one unfiltered fetch + a client-side Set is simpler and just as correct
  // as trying to express the exclusion as a cross-table subquery via the
  // Supabase client.
  const { data: batchedRows, error: batchedError } = await supabaseAdmin
    .from('payout_batch_orders')
    .select('order_id');
  if (batchedError) throw batchedError;

  const batchedOrderIds = new Set((batchedRows ?? []).map((r) => r.order_id));
  return (orders ?? []).filter((o) => !batchedOrderIds.has(o.id));
}

/**
 * Pure calculation, no I/O — shared by the read-only "upcoming payable"
 * path and the batch-creation write path.
 */
export function computePayoutFigures(orders, unappliedClawbackCents = 0) {
  const grossCents = orders.reduce((sum, o) => sum + (o.amount_cents ?? 0), 0);
  const processingFeeCents = orders.reduce((sum, o) => sum + (o.processing_fee_cents ?? 0), 0);
  const commissionCents = Math.round(grossCents * (LC_COMMISSION_PERCENT / 100));
  const payableCents = grossCents - processingFeeCents - commissionCents - unappliedClawbackCents;

  return {
    gross_cents: grossCents,
    processing_fee_cents: processingFeeCents,
    commission_cents: commissionCents,
    clawback_cents: unappliedClawbackCents,
    payable_cents: payableCents,
  };
}

export async function getUnappliedClawbacksForPartner(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('payout_clawbacks')
    .select('id, order_id, source_batch_id, amount_cents, reason, created_at')
    .eq('partner_id', partnerId)
    .is('applied_to_batch_id', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getUpcomingPayableForPartner(partnerId) {
  const [orders, clawbacks] = await Promise.all([
    getQualifyingOrdersForPartner(partnerId),
    getUnappliedClawbacksForPartner(partnerId),
  ]);
  const clawbackCents = clawbacks.reduce((sum, c) => sum + (c.amount_cents ?? 0), 0);
  const figures = computePayoutFigures(orders, clawbackCents);

  return { ...figures, order_count: orders.length, clawbacks };
}

export async function getPayoutBatchHistoryForPartner(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('payout_batches')
    .select('id, status, gross_cents, processing_fee_cents, commission_cents, clawback_cents, payable_cents, period_from, period_to, reference, paid_at, created_at')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// ---------- Clawbacks ----------

/**
 * Called from order.service.js#transitionOrderStatus immediately after a
 * decline's Mollie refund succeeds, when the declined order was already
 * locked into a (necessarily already-paid, since batches are immutable
 * once created) payout batch. Synchronous, throws on failure — a missed
 * clawback is a real money-tracking bug, unlike the cosmetic notification
 * helpers elsewhere in order.service.js.
 */
export async function recordClawback(orderId, refundedAmountCents) {
  const { data: batchOrderRow, error: batchOrderError } = await supabaseAdmin
    .from('payout_batch_orders')
    .select('batch_id')
    .eq('order_id', orderId)
    .maybeSingle();
  if (batchOrderError) throw batchOrderError;
  if (!batchOrderRow) return null; // never batched — nothing to claw back

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('payout_batches')
    .select('id, partner_id, paid_at')
    .eq('id', batchOrderRow.batch_id)
    .maybeSingle();
  if (batchError) throw batchError;
  if (!batch) return null;

  const reference = `#LC-${orderId.slice(0, 8).toUpperCase()}`;
  const paidDate = batch.paid_at ? new Date(batch.paid_at).toISOString().slice(0, 10) : 'a prior payout';
  const reason = `Order ${reference} refunded after being included in a payout batch paid on ${paidDate}`;

  const { data: clawback, error: clawbackError } = await supabaseAdmin
    .from('payout_clawbacks')
    .insert({
      partner_id: batch.partner_id,
      order_id: orderId,
      source_batch_id: batch.id,
      amount_cents: refundedAmountCents,
      reason,
    })
    .select('id, partner_id, order_id, source_batch_id, amount_cents, reason, created_at')
    .single();
  if (clawbackError) throw clawbackError;

  return clawback;
}

export { serviceError };
