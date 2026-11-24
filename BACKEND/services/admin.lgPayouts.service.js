/**
 * services/admin.lgPayouts.service.js
 *
 * Pre-launch QA fix (point 27, "Complete money flow") — admin cross-
 * business LG payout management, mirroring services/admin.payouts.service.js
 * (LC's own) structure exactly. Bank-details verification is intentionally
 * NOT duplicated here — `verifyPayoutDetails` (payout.service.js's own,
 * imported directly) operates on the shared `partner_payout_details` row,
 * so verifying it once genuinely covers both products.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { verifyPayoutDetails, rejectPayoutDetails, adminUpsertPayoutDetails } from './admin.payouts.service.js';
import { getCanonicalLgFinancialOverview } from './lg.financial.service.js';
import {
  getQualifyingGiftInstancesForPartner,
  getUpcomingLgPayableForPartner,
  getLgPayoutBatchHistoryForPartner,
  serviceError,
} from './lg.payout.service.js';
import { getQualifyingCardRedemptionsForPartner } from './lg.card.service.js';
import { logAuditEvent } from './audit.service.js';
import { fetchAllRows, fetchAllRowsIn } from '../lib/supabasePaging.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

export { verifyPayoutDetails, rejectPayoutDetails, adminUpsertPayoutDetails };

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listLgVendorPayoutOverview({ search } = {}) {
  const partners = await fetchAllRows(() => {
    const query = supabaseAdmin.from('partners').select('id, name, email, active');
    return search ? query.or(`name.ilike.%${search}%,email.ilike.%${search}%`) : query;
  });
  if (!partners.length) return [];
  partners.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  const partnerIds = partners.map((p) => p.id);

  const [locationRows, detailsRows, lastPaidBatches, requestedRows, pendingBatchRows] = await Promise.all([
    fetchAllRowsIn('partner_id', partnerIds, () => supabaseAdmin.from('locations').select('id, name, partner_id')),
    fetchAllRowsIn('partner_id', partnerIds, () => supabaseAdmin.from('partner_payout_details').select('id, partner_id, verification_status')),
    fetchAllRowsIn('partner_id', partnerIds, () => supabaseAdmin
      .from('lg_payout_batches')
      .select('id, partner_id, payable_cents, paid_at')
      .eq('status', 'paid')),
    // LocalGifts 1.0: payouts the business itself requested and Admin has not paid yet.
    fetchAllRowsIn('partner_id', partnerIds, () => supabaseAdmin.from('lg_payout_batches').select('id, partner_id, payable_cents').eq('status', 'pending').eq('requested_by_partner', true)),
    // Every pending batch (requested by the business OR created by Admin) - the
    // dashboard's "payouts pending" count is over all of them, so the filtered
    // payouts list must be too.
    fetchAllRowsIn('partner_id', partnerIds, () => supabaseAdmin.from('lg_payout_batches').select('id, partner_id').eq('status', 'pending')),
  ]);
  lastPaidBatches.sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at)); // newest first: the loop below keeps the first per partner
  const pendingBatchCountByPartner = new Map();
  for (const r of pendingBatchRows) pendingBatchCountByPartner.set(r.partner_id, (pendingBatchCountByPartner.get(r.partner_id) ?? 0) + 1);
  const requestedByPartner = new Map();
  for (const r of requestedRows) {
    const cur = requestedByPartner.get(r.partner_id) ?? { count: 0, cents: 0 };
    requestedByPartner.set(r.partner_id, { count: cur.count + 1, cents: cur.cents + r.payable_cents });
  }

  const locationsByPartner = new Map();
  for (const loc of locationRows) {
    if (!locationsByPartner.has(loc.partner_id)) locationsByPartner.set(loc.partner_id, []);
    locationsByPartner.get(loc.partner_id).push(loc.name);
  }
  const detailsByPartner = new Map(detailsRows.map((d) => [d.partner_id, d]));
  const lastPayoutByPartner = new Map();
  for (const batch of lastPaidBatches) {
    if (!lastPayoutByPartner.has(batch.partner_id)) lastPayoutByPartner.set(batch.partner_id, batch);
  }

  const overview = await Promise.all(
    partners.map(async (partner) => {
      const upcoming = await getUpcomingLgPayableForPartner(partner.id);
      const details = detailsByPartner.get(partner.id);
      const lastPayout = lastPayoutByPartner.get(partner.id);
      return {
        partner_id: partner.id,
        partner_name: partner.name,
        partner_email: partner.email,
        locations: locationsByPartner.get(partner.id) ?? [],
        verification_status: details?.verification_status ?? 'missing',
        payable_cents: upcoming.payable_cents,
        gift_count: upcoming.gift_count,
        last_payout: lastPayout ? { amount_cents: lastPayout.payable_cents, paid_at: lastPayout.paid_at } : null,
        pending_request_count: requestedByPartner.get(partner.id)?.count ?? 0,
        pending_request_cents: requestedByPartner.get(partner.id)?.cents ?? 0,
        pending_batch_count: pendingBatchCountByPartner.get(partner.id) ?? 0,
      };
    })
  );

  // Direct product request (2026-09-23) — same ordering rule as
  // services/admin.payouts.service.js:listVendorPayoutOverview: a
  // 'pending_review' vendor outranks everyone (needs a verify action
  // before anything else can happen), then within each verification
  // tier, most real money waiting sorts first.
  overview.sort((a, b) => {
    const aPending = a.verification_status === 'pending_review' ? 0 : 1;
    const bPending = b.verification_status === 'pending_review' ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    // a business that asked to be paid comes next, ahead of ones that only have money waiting
    if ((a.pending_request_count > 0) !== (b.pending_request_count > 0)) return a.pending_request_count > 0 ? -1 : 1;
    return b.payable_cents - a.payable_cents || a.partner_name.localeCompare(b.partner_name);
  });
  return overview;
}

// ─── Detail ───────────────────────────────────────────────────────────────────

export async function getPartnerLgPayoutDetail(partnerId) {
  const { data: partner, error: partnerError } = await supabaseAdmin
    .from('partners').select('id, name, email').eq('id', partnerId).maybeSingle();
  if (partnerError) throw partnerError;
  if (!partner) throw serviceError('partner_not_found', 'Partner not found', 404);

  const [{ data: details }, instances, cardRedemptions, batches, metrics] = await Promise.all([
    supabaseAdmin
      .from('partner_payout_details')
      .select('id, account_holder_name, iban, bank_name, verification_status, verified_at, created_at, updated_at')
      .eq('partner_id', partnerId).maybeSingle(),
    getQualifyingGiftInstancesForPartner(partnerId),
    getQualifyingCardRedemptionsForPartner(partnerId), // Review-doc item 6 ("LG Card")
    getLgPayoutBatchHistoryForPartner(partnerId),
    getCanonicalLgFinancialOverview({ partnerId }),
  ]);

  // Critical Blocker #1: figures come from the same canonical pillar the
  // Admin/Business dashboards show — not a second, independent calculation.
  // Now includes card-redemption payable too (folded into this same pillar
  // by getCanonicalLgFinancialOverview — see that function's own comment).
  const figures = {
    gross_cents: metrics.payable_gross_cents,
    commission_cents: metrics.payable_commission_cents,
    payable_cents: metrics.payable_cents,
  };

  return {
    partner,
    payout_details: details ?? null,
    qualifying_gift_instances: instances,
    qualifying_card_redemptions: cardRedemptions, // Review-doc item 6 ("LG Card")
    figures: { ...figures, gift_count: instances.length, card_redemption_count: cardRedemptions.length },
    batches,
  };
}

// ─── Create batch ─────────────────────────────────────────────────────────────

export async function createLgPayoutBatch(partnerId, adminProfileId) {
  const { data: details, error: detailsError } = await supabaseAdmin
    .from('partner_payout_details').select('verification_status').eq('partner_id', partnerId).maybeSingle();
  if (detailsError) throw detailsError;
  if (!details || details.verification_status !== 'verified') {
    throw serviceError('not_verified', 'Bank details must be verified before creating a payout batch', 400);
  }

  const instances = await getQualifyingGiftInstancesForPartner(partnerId);
  const cardRedemptions = await getQualifyingCardRedemptionsForPartner(partnerId); // Review-doc item 6 ("LG Card")
  if (!instances.length && !cardRedemptions.length) {
    throw serviceError('no_payable_gifts', 'There is nothing payable for this business right now', 400);
  }

  // Critical Blocker #1: the amount actually locked into this batch (and
  // therefore paid out) is read from the same canonical payable pillar the
  // Admin/Business dashboards display — never a second, independent sum —
  // so the number a business saw as "Payable" is exactly what gets batched.
  const metrics = await getCanonicalLgFinancialOverview({ partnerId });
  const figures = {
    gross_cents: metrics.payable_gross_cents,
    commission_cents: metrics.payable_commission_cents,
    payable_cents: metrics.payable_cents,
  };
  // Review-doc item 6 ("LG Card") fix: this used to read instances[0]
  // unconditionally, which would throw for a partner with ONLY qualifying
  // card redemptions and zero gift instances (now a real, reachable case
  // since the guard above no longer requires instances.length > 0).
  const periodDates = [...instances.map((i) => i.updated_at), ...cardRedemptions.map((r) => r.redeemed_at)];
  const periodFrom = periodDates.reduce((min, d) => (d < min ? d : min), periodDates[0]);
  const periodTo = new Date().toISOString();

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('lg_payout_batches')
    .insert({
      partner_id: partnerId,
      status: 'pending',
      gross_cents: figures.gross_cents,
      commission_cents: figures.commission_cents,
      payable_cents: figures.payable_cents,
      period_from: periodFrom,
      period_to: periodTo,
      created_by: adminProfileId,
    })
    .select('*')
    .single();
  if (batchError) throw batchError;

  try {
    // `amount_cents` is the real, redeemed-so-far remainder for each
    // instance (see getQualifyingGiftInstancesForPartner) — NOT the
    // instance's full purchase price. An instance whose balance is only
    // partially redeemed can legitimately appear in a LATER batch too, once
    // more of it is redeemed (migration 159 relaxed the old
    // UNIQUE(gift_instance_id) "at most one batch, ever" constraint for
    // exactly this reason).
    if (instances.length) {
      const rows = instances.map((i) => ({ batch_id: batch.id, gift_instance_id: i.id, amount_cents: i.amount_cents }));
      const { error: insertError } = await supabaseAdmin.from('lg_payout_batch_gift_instances').insert(rows);
      if (insertError) throw insertError;
    }

    // Review-doc item 6 ("LG Card") — same locking pattern, batched per
    // REDEMPTION ROW (see migration 167's doc comment for why, unlike the
    // per-instance remainder above).
    if (cardRedemptions.length) {
      const cardRows = cardRedemptions.map((r) => ({ batch_id: batch.id, lg_card_redemption_id: r.id, amount_cents: r.amount_cents }));
      const { error: cardInsertError } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').insert(cardRows);
      if (cardInsertError) throw cardInsertError;
    }
  } catch (err) {
    // Compensating rollback — same reasoning as admin.payouts.service.js's
    // own createPayoutBatch: never leave an orphaned "pending" batch with
    // no locked gift_instances/card_redemptions behind it.
    await supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch.id);
    if (err.code === '23505') {
      throw serviceError('gift_already_batched', 'One or more Gifts or Card redemptions were just included in another batch — try again', 409);
    }
    throw err;
  }

  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PAYOUT_BATCH, entityId: batch.id, action: AUDIT_ACTION.LG_PAYOUT_BATCH_CREATED,
    actorId: adminProfileId, actorType: ACTOR_TYPE.ADMIN,
    metadata: { payable_cents: batch.payable_cents, gross_cents: batch.gross_cents, gift_count: instances.length, card_redemption_count: cardRedemptions.length },
  });
  return batch;
}

// ─── Mark paid ────────────────────────────────────────────────────────────────

export async function markLgBatchPaid(batchId, adminProfileId, { reference, paidAt } = {}) {
  if (!reference || !reference.trim()) throw serviceError('reference_required', 'A payment reference is required', 400);

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('lg_payout_batches').select('id, status').eq('id', batchId).maybeSingle();
  if (batchError) throw batchError;
  if (!batch) throw serviceError('batch_not_found', 'Payout batch not found', 404);
  if (batch.status !== 'pending') throw serviceError('invalid_batch_status', 'Only a pending batch can be marked as paid', 409);

  const { data, error } = await supabaseAdmin
    .from('lg_payout_batches')
    .update({
      status: 'paid',
      reference: reference.trim(),
      paid_at: paidAt ? new Date(paidAt).toISOString() : new Date().toISOString(),
      paid_by: adminProfileId,
    })
    .eq('id', batchId).select('*').single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: data.partner_id, entityType: ENTITY_TYPE.PAYOUT_BATCH, entityId: data.id, action: AUDIT_ACTION.LG_PAYOUT_BATCH_PAID,
    actorId: adminProfileId, actorType: ACTOR_TYPE.ADMIN,
    metadata: { payable_cents: data.payable_cents, reference: data.reference, paid_at: data.paid_at, requested_by_partner: !!data.requested_by_partner },
  });
  notifyLgPayoutPaid(data).catch((err) => console.error('[admin.lgPayouts] notifyLgPayoutPaid error (silent):', err.message));
  return data;
}

async function notifyLgPayoutPaid(batch) {
  const { data: partner, error } = await supabaseAdmin.from('partners').select('name, email, locale').eq('id', batch.partner_id).maybeSingle();
  if (error) throw error;
  if (!partner?.email) return;
  const { sendLgPayoutPaidEmail } = await import('../lib/email.js');
  await sendLgPayoutPaidEmail({
    to: partner.email, name: partner.name ?? 'there', amountCents: batch.payable_cents,
    reference: batch.reference, periodFrom: batch.period_from, periodTo: batch.period_to, paidAt: batch.paid_at,
    idempotencyKey: `lg-payout-paid:${batch.id}`,
    // Client doc "LG - Review" point 4 — the account's real primary language.
    locale: partner.locale,
  });
}

// ─── Cancel ───────────────────────────────────────────────────────────────────

export async function cancelLgBatch(batchId, { actorId = null, actorType = ACTOR_TYPE.ADMIN, reason = null, action = AUDIT_ACTION.LG_PAYOUT_BATCH_CANCELLED } = {}) {
  const { data: batch, error: batchError } = await supabaseAdmin
    .from('lg_payout_batches').select('id, status, partner_id, payable_cents, requested_by_partner').eq('id', batchId).maybeSingle();
  if (batchError) throw batchError;
  if (!batch) throw serviceError('batch_not_found', 'Payout batch not found', 404);
  if (batch.status !== 'pending') throw serviceError('invalid_batch_status', 'Only a pending batch can be cancelled', 409);

  const { error: freeError } = await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().eq('batch_id', batchId);
  if (freeError) throw freeError;

  // Review-doc item 6 ("LG Card") — same "free these back up for a future
  // batch" treatment as gift instances above.
  const { error: freeCardError } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').delete().eq('batch_id', batchId);
  if (freeCardError) throw freeCardError;

  const { data, error } = await supabaseAdmin
    .from('lg_payout_batches').update({ status: 'cancelled' }).eq('id', batchId).select('id, status').single();
  if (error) throw error;
  await logAuditEvent({
    partnerId: batch.partner_id, entityType: ENTITY_TYPE.PAYOUT_BATCH, entityId: batch.id, action,
    actorId, actorType, reason, metadata: { payable_cents: batch.payable_cents, requested_by_partner: !!batch.requested_by_partner },
  });
  return data;
}
