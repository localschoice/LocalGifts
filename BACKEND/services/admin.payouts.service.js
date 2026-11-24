/**
 * services/admin.payouts.service.js
 *
 * Data layer for admin cross-vendor payout management. All queries use the
 * service role client (bypasses RLS).
 *
 * Exports:
 *   listVendorPayoutOverview(opts) → every partner + payable + verification status + last payout
 *   getPartnerPayoutDetail(partnerId) → full drill-in detail for one partner
 *   verifyPayoutDetails(partnerId, adminProfileId) → mark bank details verified
 *   adminUpsertPayoutDetails(partnerId, adminId, fields) → admin directly enters/corrects bank details
 *   createPayoutBatch(partnerId, adminProfileId) → snapshot qualifying orders into a new batch
 *   markBatchPaid(batchId, adminProfileId, opts) → record a manual bank transfer as done
 *   cancelBatch(batchId) → undo a pending (not yet paid) batch, freeing its orders
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  getQualifyingOrdersForPartner,
  getUnappliedClawbacksForPartner,
  getUpcomingPayableForPartner,
  getPayoutBatchHistoryForPartner,
  getPayoutAgreementHistory,
  computePayoutFigures,
  serviceError,
} from './payout.service.js';
import { isValidIban } from '../lib/iban.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

// ─── List ─────────────────────────────────────────────────────────────────────

/**
 * @param {{ search?: string }} opts
 */
export async function listVendorPayoutOverview({ search } = {}) {
  let partnerQuery = supabaseAdmin
    .from('partners')
    .select('id, name, email, active')
    .order('name', { ascending: true });

  if (search) {
    partnerQuery = partnerQuery.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
  }

  const { data: partners, error: partnersError } = await partnerQuery;
  if (partnersError) throw partnersError;

  if (!partners?.length) return [];

  const partnerIds = partners.map((p) => p.id);

  const [{ data: locationRows }, { data: detailsRows }, { data: lastPaidBatches }] = await Promise.all([
    supabaseAdmin.from('locations').select('id, name, partner_id').in('partner_id', partnerIds),
    supabaseAdmin
      .from('partner_payout_details')
      .select('partner_id, verification_status')
      .in('partner_id', partnerIds),
    supabaseAdmin
      .from('payout_batches')
      .select('partner_id, payable_cents, paid_at')
      .in('partner_id', partnerIds)
      .eq('status', 'paid')
      .order('paid_at', { ascending: false }),
  ]);

  const locationsByPartner = new Map();
  for (const loc of locationRows ?? []) {
    if (!locationsByPartner.has(loc.partner_id)) locationsByPartner.set(loc.partner_id, []);
    locationsByPartner.get(loc.partner_id).push(loc.name);
  }

  const detailsByPartner = new Map((detailsRows ?? []).map((d) => [d.partner_id, d]));

  // First (most recent) paid batch per partner — rows are already ordered
  // paid_at desc, so the first match wins.
  const lastPayoutByPartner = new Map();
  for (const batch of lastPaidBatches ?? []) {
    if (!lastPayoutByPartner.has(batch.partner_id)) lastPayoutByPartner.set(batch.partner_id, batch);
  }

  const overview = await Promise.all(
    partners.map(async (partner) => {
      const upcoming = await getUpcomingPayableForPartner(partner.id);
      const details = detailsByPartner.get(partner.id);
      const lastPayout = lastPayoutByPartner.get(partner.id);

      return {
        partner_id: partner.id,
        partner_name: partner.name,
        partner_email: partner.email,
        locations: locationsByPartner.get(partner.id) ?? [],
        verification_status: details?.verification_status ?? 'missing',
        payable_cents: upcoming.payable_cents,
        order_count: upcoming.order_count,
        last_payout: lastPayout
          ? { amount_cents: lastPayout.payable_cents, paid_at: lastPayout.paid_at }
          : null,
      };
    })
  );

  // Direct product request (2026-09-23) — "most important action one
  // should be listed first," refined the same day: a vendor stuck at
  // 'pending_review' needs an admin action (verify) before ANYTHING else
  // about them can happen — that outranks even a large payable_cents on
  // an already-verified vendor, since the verified one can be paid right
  // now and the pending one structurally can't yet. Within each of those
  // two tiers, still sorted by "most real money waiting" first; final
  // tie-break is name, for a stable list.
  overview.sort((a, b) => {
    const aPending = a.verification_status === 'pending_review' ? 0 : 1;
    const bPending = b.verification_status === 'pending_review' ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return b.payable_cents - a.payable_cents || a.partner_name.localeCompare(b.partner_name);
  });

  return overview;
}

// ─── Detail ───────────────────────────────────────────────────────────────────

export async function getPartnerPayoutDetail(partnerId) {
  const { data: partner, error: partnerError } = await supabaseAdmin
    .from('partners')
    .select('id, name, email')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerError) throw partnerError;
  if (!partner) throw serviceError('partner_not_found', 'Partner not found', 404);

  const [{ data: details }, agreementHistory, orders, clawbacks, batches] = await Promise.all([
    supabaseAdmin
      .from('partner_payout_details')
      .select('id, account_holder_name, iban, bank_name, verification_status, verified_at, created_at, updated_at')
      .eq('partner_id', partnerId)
      .maybeSingle(),
    getPayoutAgreementHistory(partnerId),
    getQualifyingOrdersForPartner(partnerId),
    getUnappliedClawbacksForPartner(partnerId),
    getPayoutBatchHistoryForPartner(partnerId),
  ]);

  const clawbackCents = clawbacks.reduce((sum, c) => sum + (c.amount_cents ?? 0), 0);
  const figures = computePayoutFigures(orders, clawbackCents);

  return {
    partner,
    payout_details: details ?? null,
    agreement_history: agreementHistory,
    qualifying_orders: orders,
    clawbacks,
    figures: { ...figures, order_count: orders.length },
    batches,
  };
}

// ─── Verify ───────────────────────────────────────────────────────────────────

export async function verifyPayoutDetails(partnerId, adminProfileId) {
  const { data: existing, error: existingError } = await supabaseAdmin
    .from('partner_payout_details')
    .select('id')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (existingError) throw existingError;
  if (!existing) throw serviceError('payout_details_missing', 'This vendor has not submitted payout details yet', 400);

  const { data, error } = await supabaseAdmin
    .from('partner_payout_details')
    // `admin_note: null` — approving clears any stale rejection note from a
    // prior round (this business may have been rejected once, fixed it,
    // and is now being approved on a resubmission).
    .update({ verification_status: 'verified', verified_by: adminProfileId, verified_at: new Date().toISOString(), admin_note: null })
    .eq('partner_id', partnerId)
    .select('id, verification_status, verified_at')
    .single();
  if (error) throw error;
  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PAYOUT_DETAILS, entityId: existing.id, action: AUDIT_ACTION.PAYOUT_DETAILS_VERIFIED,
    actorId: adminProfileId, actorType: ACTOR_TYPE.ADMIN, metadata: { verification_status: 'verified' },
  });
  return data;
}

// ─── Reject ───────────────────────────────────────────────────────────────────

/**
 * Critical Blocker #2 ("Bank/payout details are missing from Business
 * Onboarding") — the real "ask for changes" action for payout details,
 * requested directly: admin must be able to reject submitted bank details
 * (e.g. an IBAN/account-holder-name mismatch) with a note the business can
 * see, rather than leaving them stuck at 'pending_review' with no
 * explanation. Deliberately does NOT touch `partners.onboarding_status` —
 * this is a narrow, payout-only correction (the business stays exactly
 * where it is, `approved_awaiting_payment` or `paid_awaiting_activation`);
 * `onboardingRoute.js`'s own gate already forces the business back onto the
 * real payout-details page the moment `verification_status === 'rejected'`,
 * without needing a second "changes_required"-shaped status for this.
 */
export async function rejectPayoutDetails(partnerId, adminProfileId, note) {
  if (!note || !note.trim()) {
    throw serviceError('note_required', 'A reason is required when requesting changes to payout details', 400);
  }

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('partner_payout_details')
    .select('id')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (existingError) throw existingError;
  if (!existing) throw serviceError('payout_details_missing', 'This vendor has not submitted payout details yet', 400);

  const { data, error } = await supabaseAdmin
    .from('partner_payout_details')
    .update({
      verification_status: 'rejected',
      admin_note: note.trim(),
      verified_by: adminProfileId,
      verified_at: null,
    })
    .eq('partner_id', partnerId)
    .select('id, verification_status, admin_note')
    .single();
  if (error) throw error;
  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PAYOUT_DETAILS, entityId: existing.id, action: AUDIT_ACTION.PAYOUT_DETAILS_REJECTED,
    actorId: adminProfileId, actorType: ACTOR_TYPE.ADMIN, reason: note.trim(), metadata: { verification_status: 'rejected' },
  });
  return data;
}

// ─── Direct admin edit ────────────────────────────────────────────────────────

/**
 * Critical Blocker #3 ("Admin must have full manual control over ALL
 * Business data") — bank/payout details were previously verify/reject-only
 * from the admin side (the business is the only party who could ever type
 * the actual account holder name/IBAN in). This lets an admin directly
 * enter or correct payout details on a business's behalf — e.g. over the
 * phone, or fixing a typo'd IBAN without a request-changes round trip —
 * writing to the exact same `partner_payout_details` row the business's own
 * Settings page and the onboarding payout step read/write, never a second
 * copy. Reuses the real IBAN mod-97 validator (`lib/iban.js`), the same
 * check the business's own submission path enforces.
 *
 * Unlike a business submission, this does NOT reset to `pending_review` —
 * an admin directly entering the details is itself the verification (same
 * trust level as clicking "Verify" on a business-submitted one), so this
 * sets `verification_status: 'verified'` immediately with `verified_by`
 * set to the acting admin. No terms-agreement row is inserted — that's a
 * business-facing legal acknowledgment, not something an admin can consent
 * to on the business's behalf.
 */
export async function adminUpsertPayoutDetails(partnerId, adminId, { accountHolderName, iban, bankName }) {
  if (!accountHolderName?.trim() || !iban?.trim() || !bankName?.trim()) {
    throw serviceError('missing_fields', 'Account holder name, IBAN and bank name are all required', 400);
  }
  if (!isValidIban(iban)) {
    throw serviceError('invalid_iban', 'Please enter a valid IBAN.', 400);
  }

  const { data: before } = await supabaseAdmin
    .from('partner_payout_details')
    .select('account_holder_name, iban, bank_name, verification_status')
    .eq('partner_id', partnerId)
    .maybeSingle();

  const payload = {
    partner_id: partnerId,
    account_holder_name: accountHolderName.trim(),
    iban: iban.trim().toUpperCase(),
    bank_name: bankName.trim(),
    verification_status: 'verified',
    verified_by: adminId,
    verified_at: new Date().toISOString(),
    admin_note: null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabaseAdmin
    .from('partner_payout_details')
    .upsert(payload, { onConflict: 'partner_id' })
    .select('id, partner_id, account_holder_name, iban, bank_name, verification_status, verified_at, created_at, updated_at')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.PAYOUT_DETAILS,
    entityId: data.id,
    action: AUDIT_ACTION.PAYOUT_DETAILS_ADMIN_EDITED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: {
      before: before ?? null,
      after: { account_holder_name: data.account_holder_name, iban: data.iban, bank_name: data.bank_name, verification_status: data.verification_status },
    },
  });

  return data;
}

// ─── Create batch ─────────────────────────────────────────────────────────────

export async function createPayoutBatch(partnerId, adminProfileId) {
  const { data: details, error: detailsError } = await supabaseAdmin
    .from('partner_payout_details')
    .select('verification_status')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (detailsError) throw detailsError;
  if (!details || details.verification_status !== 'verified') {
    throw serviceError('not_verified', 'Bank details must be verified before creating a payout batch', 400);
  }

  const [orders, clawbacks] = await Promise.all([
    getQualifyingOrdersForPartner(partnerId),
    getUnappliedClawbacksForPartner(partnerId),
  ]);

  if (!orders.length && !clawbacks.length) {
    throw serviceError('no_payable_orders', 'There is nothing payable for this vendor right now', 400);
  }

  const clawbackCents = clawbacks.reduce((sum, c) => sum + (c.amount_cents ?? 0), 0);
  const figures = computePayoutFigures(orders, clawbackCents);

  const periodFrom = orders.length
    ? orders.reduce((min, o) => (o.paid_at < min ? o.paid_at : min), orders[0].paid_at)
    : new Date().toISOString();
  const periodTo = new Date().toISOString();

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('payout_batches')
    .insert({
      partner_id: partnerId,
      status: 'pending',
      gross_cents: figures.gross_cents,
      processing_fee_cents: figures.processing_fee_cents,
      commission_cents: figures.commission_cents,
      clawback_cents: figures.clawback_cents,
      payable_cents: figures.payable_cents,
      period_from: periodFrom,
      period_to: periodTo,
      created_by: adminProfileId,
    })
    .select('*')
    .single();
  if (batchError) throw batchError;

  try {
    if (orders.length) {
      const rows = orders.map((o) => ({
        batch_id: batch.id,
        order_id: o.id,
        amount_cents: o.amount_cents,
        processing_fee_cents: o.processing_fee_cents,
      }));
      const { error: insertError } = await supabaseAdmin.from('payout_batch_orders').insert(rows);
      if (insertError) throw insertError;
    }

    if (clawbacks.length) {
      const clawbackIds = clawbacks.map((c) => c.id);
      const { error: applyError } = await supabaseAdmin
        .from('payout_clawbacks')
        .update({ applied_to_batch_id: batch.id, applied_at: new Date().toISOString() })
        .in('id', clawbackIds);
      if (applyError) throw applyError;
    }
  } catch (err) {
    // Compensating rollback — never leave an orphaned "pending" batch with
    // no locked orders/clawbacks behind it (e.g. a race where another
    // request batched one of these orders a moment earlier and the unique
    // index on payout_batch_orders.order_id rejected the insert).
    await supabaseAdmin.from('payout_batches').delete().eq('id', batch.id);
    if (err.code === '23505') {
      throw serviceError('order_already_batched', 'One or more orders were just included in another batch — try again', 409);
    }
    throw err;
  }

  return batch;
}

// ─── Mark paid ────────────────────────────────────────────────────────────────

export async function markBatchPaid(batchId, adminProfileId, { reference, paidAt } = {}) {
  if (!reference || !reference.trim()) {
    throw serviceError('reference_required', 'A payment reference is required', 400);
  }

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('payout_batches')
    .select('id, status')
    .eq('id', batchId)
    .maybeSingle();
  if (batchError) throw batchError;
  if (!batch) throw serviceError('batch_not_found', 'Payout batch not found', 404);
  if (batch.status !== 'pending') {
    throw serviceError('invalid_batch_status', 'Only a pending batch can be marked as paid', 409);
  }

  const { data, error } = await supabaseAdmin
    .from('payout_batches')
    .update({
      status: 'paid',
      reference: reference.trim(),
      paid_at: paidAt ? new Date(paidAt).toISOString() : new Date().toISOString(),
      paid_by: adminProfileId,
    })
    .eq('id', batchId)
    .select('*')
    .single();
  if (error) throw error;

  // Fire-and-forget confirmation email — never blocks the mark-paid
  // response, mirrors order.service.js#notifyOrderStatusChanged's decline
  // email (the transfer itself already happened by this point; a failed
  // email here is a UX miss, not a money-tracking bug).
  notifyPayoutPaid(data).catch((err) => {
    console.error('[admin.payouts] notifyPayoutPaid error (silent):', err.message);
  });

  return data;
}

async function notifyPayoutPaid(batch) {
  const { data: partner, error } = await supabaseAdmin
    .from('partners')
    .select('name, email, locale')
    .eq('id', batch.partner_id)
    .maybeSingle();
  if (error) throw error;
  if (!partner?.email) return;

  const { sendPayoutPaidEmail } = await import('../lib/email.js');
  await sendPayoutPaidEmail({
    to: partner.email,
    name: partner.name ?? 'there',
    amountCents: batch.payable_cents,
    reference: batch.reference,
    periodFrom: batch.period_from,
    periodTo: batch.period_to,
    // Client doc "LG - Review" point 4 — the account's real primary language.
    locale: partner.locale,
  });
}

// ─── Cancel ───────────────────────────────────────────────────────────────────

/**
 * Only allowed while a batch is still `pending` — undoes a mis-created
 * batch before any money has actually moved. Frees its orders (deletes the
 * payout_batch_orders rows so they're eligible for a future batch again)
 * and un-applies any clawbacks it had folded in.
 */
export async function cancelBatch(batchId) {
  const { data: batch, error: batchError } = await supabaseAdmin
    .from('payout_batches')
    .select('id, status')
    .eq('id', batchId)
    .maybeSingle();
  if (batchError) throw batchError;
  if (!batch) throw serviceError('batch_not_found', 'Payout batch not found', 404);
  if (batch.status !== 'pending') {
    throw serviceError('invalid_batch_status', 'Only a pending batch can be cancelled', 409);
  }

  const { error: freeOrdersError } = await supabaseAdmin.from('payout_batch_orders').delete().eq('batch_id', batchId);
  if (freeOrdersError) throw freeOrdersError;

  const { error: unapplyError } = await supabaseAdmin
    .from('payout_clawbacks')
    .update({ applied_to_batch_id: null, applied_at: null })
    .eq('applied_to_batch_id', batchId);
  if (unapplyError) throw unapplyError;

  const { data, error } = await supabaseAdmin
    .from('payout_batches')
    .update({ status: 'cancelled' })
    .eq('id', batchId)
    .select('id, status')
    .single();
  if (error) throw error;
  return data;
}
