/**
 * services/lg.payoutRequest.service.js
 *
 * LocalGifts 1.0 brief: a business can request a payout once it has EUR 50 or more in eligible balance, for the whole balance or for part of it.
 *
 * A request is an ordinary pending lg_payout_batches row (so Admin marks it paid / cancels it exactly like a batch it created itself), flagged
 * `requested_by_partner`. The money it covers is locked the same way an admin batch locks it, from the same two sources and the same "what is
 * payable" functions (services/lg.payout.service.js, services/lg.card.service.js), so the balance a business sees is the balance it can request.
 *
 * Which gifts a partial request covers: oldest first. A gift's redeemed amount can be split (the batch table stores an amount per gift, see
 * migration 159), so the last gift may be covered in part and its remainder stays available. A card redemption is one whole event (migration 167)
 * and cannot be split; one that does not fit the amount still needed is skipped.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getQualifyingGiftInstancesForPartner, serviceError } from './lg.payout.service.js';
import { getQualifyingCardRedemptionsForPartner } from './lg.card.service.js';
import { cancelLgBatch } from './admin.lgPayouts.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, actorTypeFromPartnerRole } from '../constants/auditEvents.js';
import { LG_COMMISSION_PERCENT, LG_MIN_PAYOUT_REQUEST_CENTS } from '../constants/lgPayouts.js';
import { fetchAllRowsIn } from '../lib/supabasePaging.js';

const netOf = (grossCents) => grossCents - Math.round((grossCents * LG_COMMISSION_PERCENT) / 100);
const grossFor = (netCents) => (LG_COMMISSION_PERCENT > 0 ? Math.ceil((netCents * 100) / (100 - LG_COMMISSION_PERCENT)) : netCents);

/** What a request can be made against right now, by the same functions the batch flow uses. */
async function loadAvailable(partnerId) {
  const [instances, cards] = await Promise.all([getQualifyingGiftInstancesForPartner(partnerId), getQualifyingCardRedemptionsForPartner(partnerId)]);
  const items = [
    ...instances.map((i) => ({ kind: 'instance', id: i.id, amount: i.amount_cents, at: i.updated_at, splittable: true })),
    ...cards.map((c) => ({ kind: 'card', id: c.id, amount: c.amount_cents, at: c.redeemed_at, splittable: false })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));
  const grossCents = items.reduce((s, i) => s + i.amount, 0);
  return { items, grossCents, netCents: netOf(grossCents) };
}

/** Oldest-first allocation of `targetGross`. Returns the lines to lock and how much could not be matched. */
export function allocate(items, targetGross) {
  const lines = [];
  let remaining = targetGross;
  for (const item of items) {
    if (remaining <= 0) break;
    if (item.amount <= remaining) {
      lines.push({ ...item, take: item.amount });
      remaining -= item.amount;
    } else if (item.splittable) {
      lines.push({ ...item, take: remaining });
      remaining = 0;
    } // a whole-event item larger than what is still needed is skipped
  }
  return { lines, unmatched: remaining };
}

/**
 * Two requests that locked the same gifts at the same moment: the one created first keeps its lock, the later one backs out, so exactly one wins
 * instead of both failing. Order is created_at, then id, so both sides reach the same verdict.
 */
async function hasEarlierCompetingBatch(batch, lines) {
  const ids = lines.filter((l) => l.kind === 'instance').map((l) => l.id);
  if (!ids.length) return true;
  const rows = await fetchAllRowsIn('gift_instance_id', ids, () => supabaseAdmin
    .from('lg_payout_batch_gift_instances')
    .select('id, batch_id, batch:lg_payout_batches(id, created_at, status)')
    .neq('batch_id', batch.id));
  return rows.some((row) => {
    const other = row.batch;
    if (!other || other.status !== 'pending') return false;
    return other.created_at < batch.created_at || (other.created_at === batch.created_at && other.id < batch.id);
  });
}

export async function requestLgPayout(partnerId, amountCents, actor = {}) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw serviceError('invalid_amount', 'Enter a valid amount', 400);
  if (amountCents < LG_MIN_PAYOUT_REQUEST_CENTS) {
    throw serviceError('below_minimum', `A payout request must be at least EUR ${(LG_MIN_PAYOUT_REQUEST_CENTS / 100).toFixed(2)}`, 400);
  }

  const { data: details, error: detailsError } = await supabaseAdmin
    .from('partner_payout_details').select('verification_status').eq('partner_id', partnerId).maybeSingle();
  if (detailsError) throw detailsError;
  if (!details || details.verification_status !== 'verified') {
    throw serviceError('not_verified', 'Your bank details must be verified before you can request a payout', 400);
  }

  const available = await loadAvailable(partnerId);
  if (amountCents > available.netCents) {
    throw serviceError('amount_exceeds_balance', 'That is more than your available balance', 400);
  }

  const wantsAll = amountCents === available.netCents;
  const { lines, unmatched } = wantsAll ? { lines: available.items.map((i) => ({ ...i, take: i.amount })), unmatched: 0 } : allocate(available.items, grossFor(amountCents));
  if (unmatched > 0) {
    const suggestion = netOf(grossFor(amountCents) - unmatched);
    const err = serviceError('amount_not_exact', 'That exact amount cannot be paid out right now. Try a slightly different amount or request your full balance.', 400);
    err.suggested_cents = suggestion >= LG_MIN_PAYOUT_REQUEST_CENTS ? suggestion : null;
    throw err;
  }

  const grossCents = lines.reduce((s, l) => s + l.take, 0);
  const commissionCents = grossCents - netOf(grossCents);
  const now = new Date().toISOString();
  const periodFrom = lines.map((l) => l.at).reduce((min, d) => (d < min ? d : min));

  const { data: batch, error: batchError } = await supabaseAdmin
    .from('lg_payout_batches')
    .insert({
      partner_id: partnerId,
      status: 'pending',
      gross_cents: grossCents,
      commission_cents: commissionCents,
      payable_cents: grossCents - commissionCents,
      period_from: periodFrom,
      period_to: now,
      created_by: null,
      requested_by_partner: true,
      requested_at: now,
    })
    .select('*')
    .single();
  if (batchError) throw batchError;

  const rollback = () => supabaseAdmin.from('lg_payout_batches').delete().eq('id', batch.id);
  try {
    const instanceRows = lines.filter((l) => l.kind === 'instance').map((l) => ({ batch_id: batch.id, gift_instance_id: l.id, amount_cents: l.take }));
    const cardRows = lines.filter((l) => l.kind === 'card').map((l) => ({ batch_id: batch.id, lg_card_redemption_id: l.id, amount_cents: l.take }));
    if (instanceRows.length) {
      const { error } = await supabaseAdmin.from('lg_payout_batch_gift_instances').insert(instanceRows);
      if (error) throw error;
    }
    if (cardRows.length) {
      const { error } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').insert(cardRows);
      if (error) throw error;
    }

    // Two requests at the same moment could both lock the same redeemed money (a gift's remainder has no uniqueness guard). Re-read what is
    // still available: each gift we took from must now have exactly (what it had - what we took) left, otherwise someone else locked it too.
    const after = await getQualifyingGiftInstancesForPartner(partnerId);
    const left = new Map(after.map((i) => [i.id, i.amount_cents]));
    const before = new Map(available.items.filter((i) => i.kind === 'instance').map((i) => [i.id, i.amount]));
    const clash = lines.some((l) => l.kind === 'instance' && (left.get(l.id) ?? 0) < before.get(l.id) - l.take);
    if (clash && (await hasEarlierCompetingBatch(batch, lines))) throw Object.assign(new Error('clash'), { code: 'balance_changed' });
  } catch (err) {
    await rollback();
    if (err.code === '23505' || err.code === 'balance_changed') {
      throw serviceError('balance_changed', 'Your balance just changed. Please try again.', 409);
    }
    throw err;
  }

  await logAuditEvent({
    partnerId, entityType: ENTITY_TYPE.PAYOUT_BATCH, entityId: batch.id, action: AUDIT_ACTION.LG_PAYOUT_REQUESTED,
    actorId: actor.profileId ?? null, actorType: actorTypeFromPartnerRole(actor.role),
    metadata: { requested_cents: amountCents, payable_cents: batch.payable_cents, full_balance: wantsAll, gift_count: lines.filter((l) => l.kind === 'instance').length, card_redemption_count: lines.filter((l) => l.kind === 'card').length },
  });
  return batch;
}

/** A business may withdraw its own request until Admin has paid it. Frees the locked gifts again (same code Admin's cancel uses). */
export async function cancelLgPayoutRequest(partnerId, batchId, actor = {}) {
  const { data: batch, error } = await supabaseAdmin
    .from('lg_payout_batches').select('id, partner_id, status, requested_by_partner').eq('id', batchId).maybeSingle();
  if (error) throw error;
  if (!batch || batch.partner_id !== partnerId) throw serviceError('batch_not_found', 'Payout request not found', 404);
  if (!batch.requested_by_partner) throw serviceError('not_a_request', 'Only a payout you requested can be cancelled here', 403);
  return cancelLgBatch(batchId, { actorId: actor.profileId ?? null, actorType: actorTypeFromPartnerRole(actor.role), action: AUDIT_ACTION.LG_PAYOUT_REQUEST_CANCELLED }); // throws 409 if it is no longer pending
}
