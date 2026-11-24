/**
 * services/adminAvailability.service.js
 *
 * Review #10 - Admin controls for the three consumer-facing availability
 * states (see lib/availability.js) on a Gift or on a business (location):
 *   live / stopped_for_sale / not_redeemable
 *
 * Rules enforced here:
 *   - Every change needs a written reason (Admin controls reason, effect on
 *     purchases and resolution); every change is audited (audit_events).
 *   - STOPPED_FOR_SALE is always safe: no new sales, bought vouchers keep working.
 *   - NOT_REDEEMABLE blocks redemption too, so it needs an explicit
 *     confirmation that redemption is truly impossible, and the outstanding
 *     balances / Gifts / payouts are returned so Admin checks them first.
 *   - Nothing here creates credit, replacements or compensation, and no
 *     purchase record is touched, so purchased Gifts and history are retained.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { AVAILABILITY, AVAILABILITY_STATES, consumerAvailability } from '../lib/availability.js';
import { getUnredeemedGiftInstancesForPartner, getQualifyingGiftInstancesForPartner } from './lg.payout.service.js';
import { fetchAllRows } from '../lib/supabasePaging.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';

const FIELDS = 'availability_state, availability_reason, availability_effect, availability_resolution, availability_changed_at, availability_changed_by';

function serviceError(code, message, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

const present = (row) => ({
  state: row.availability_state ?? AVAILABILITY.LIVE,
  reason: row.availability_reason ?? null,
  effect: row.availability_effect ?? null,
  resolution: row.availability_resolution ?? null,
  changed_at: row.availability_changed_at ?? null,
  changed_by: row.availability_changed_by ?? null,
});

/**
 * What is still outstanding for a business (or one of its Gifts): vouchers sold
 * and not fully used (with their remaining value), Gifts scheduled but not yet
 * sent, and redeemed value not yet paid out. This is what Admin checks before
 * deciding a state is truly impossible to redeem.
 */
async function computeOutstanding({ partnerId, locationId, giftId }) {
  const [unredeemed, payable] = await Promise.all([
    getUnredeemedGiftInstancesForPartner(partnerId),
    getQualifyingGiftInstancesForPartner(partnerId),
  ]);
  const inScope = (row) => row.location_id === locationId;

  let instances = unredeemed.filter(inScope);
  let payouts = payable.filter(inScope);
  if (giftId) {
    // narrow to this one Gift via its instances
    const rows = await fetchAllRows(() => supabaseAdmin.from('gift_instances').select('id').eq('gift_template_id', giftId));
    const ids = new Set(rows.map((r) => r.id));
    instances = instances.filter((r) => ids.has(r.id));
    payouts = payouts.filter((r) => ids.has(r.id));
  }

  const remaining = (r) => (r.type === 'value' || r.value_cents != null ? (r.balance_cents ?? r.value_cents ?? 0) : r.price_paid_cents ?? 0);
  return {
    unredeemed_instances: instances.length,
    unredeemed_value_cents: instances.reduce((sum, r) => sum + remaining(r), 0),
    scheduled_unsent: instances.filter((r) => r.status === 'scheduled').length,
    unpaid_payout_instances: payouts.length,
    unpaid_payout_cents: payouts.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0),
  };
}

async function recentHistory({ entityType, entityId, partnerId }) {
  const { data, error } = await supabaseAdmin
    .from('audit_events')
    .select('id, created_at, actor_id, reason, metadata')
    .eq('partner_id', partnerId)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .eq('action', AUDIT_ACTION.AVAILABILITY_CHANGED)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return data ?? [];
}

export async function getLocationAvailability(locationId) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .select(`id, name, active, partner_id, partner:partners(onboarding_status, active), ${FIELDS}`)
    .eq('id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!location) return null;

  const [outstanding, history, giftCount] = await Promise.all([
    computeOutstanding({ partnerId: location.partner_id, locationId }),
    recentHistory({ entityType: ENTITY_TYPE.LOCATION, entityId: locationId, partnerId: location.partner_id }),
    supabaseAdmin.from('gifts').select('id', { count: 'exact', head: true }).eq('location_id', locationId).eq('status', 'published'),
  ]);

  return {
    target: 'location',
    id: location.id,
    name: location.name,
    active: location.active,
    ...present(location),
    // What a customer sees for this business on its own (Gifts may add their own restriction).
    consumer_state: consumerAvailability({ gift: {}, location }).state,
    published_gifts: giftCount.count ?? 0,
    outstanding,
    history,
  };
}

export async function getGiftAvailability(giftId) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .select(`id, title_en, title_nl, status, end_date, quantity_limit, quantity_sold, location_id, ${FIELDS}, location:locations(id, name, active, partner_id, availability_state, partner:partners(onboarding_status, active))`)
    .eq('id', giftId)
    .maybeSingle();
  if (error) throw error;
  if (!gift) return null;

  const partnerId = gift.location?.partner_id;
  const [outstanding, history] = await Promise.all([
    computeOutstanding({ partnerId, locationId: gift.location_id, giftId }),
    recentHistory({ entityType: ENTITY_TYPE.GIFT, entityId: giftId, partnerId }),
  ]);

  return {
    target: 'gift',
    id: gift.id,
    name: gift.title_en || gift.title_nl,
    status: gift.status,
    ...present(gift),
    business_state: gift.location?.availability_state ?? AVAILABILITY.LIVE,
    consumer_state: consumerAvailability({ gift, location: gift.location }).state,
    outstanding,
    history,
  };
}

/**
 * Sets the state of a Gift or a business.
 *
 * @param {{ targetType: 'gift'|'location', id: string, state: string, reason: string, effect?: string, resolution?: string, impossibleConfirmed?: boolean, actorId: string }} input
 */
export async function setAvailability({ targetType, id, state, reason, effect, resolution, impossibleConfirmed, actorId }) {
  if (!AVAILABILITY_STATES.includes(state)) throw serviceError('invalid_state', `state must be one of: ${AVAILABILITY_STATES.join(', ')}`);
  if (!reason?.trim()) throw serviceError('reason_required', 'A reason is required for every availability change');
  if (state === AVAILABILITY.NOT_REDEEMABLE && impossibleConfirmed !== true) {
    throw serviceError('confirmation_required', 'Not redeemable stops redemption of vouchers people already paid for. Confirm that redemption is truly impossible after checking the outstanding balances, Gifts and payouts.');
  }

  const table = targetType === 'gift' ? 'gifts' : 'locations';
  const select = targetType === 'gift' ? `id, location:locations(partner_id), ${FIELDS}` : `id, partner_id, ${FIELDS}`;
  const { data: row, error } = await supabaseAdmin.from(table).select(select).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!row) return null;

  const partnerId = targetType === 'gift' ? row.location?.partner_id : row.partner_id;
  const before = present(row);
  const update = {
    availability_state: state,
    availability_reason: reason.trim(),
    availability_effect: effect?.trim() || null,
    availability_resolution: resolution?.trim() || null,
    availability_changed_at: new Date().toISOString(),
    availability_changed_by: actorId,
  };
  const { error: updateError } = await supabaseAdmin.from(table).update(update).eq('id', id);
  if (updateError) throw updateError;

  await logAuditEvent({
    partnerId,
    entityType: targetType === 'gift' ? ENTITY_TYPE.GIFT : ENTITY_TYPE.LOCATION,
    entityId: id,
    action: AUDIT_ACTION.AVAILABILITY_CHANGED,
    actorId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: reason.trim(),
    metadata: { before, after: { state, reason: update.availability_reason, effect: update.availability_effect, resolution: update.availability_resolution }, impossible_confirmed: impossibleConfirmed === true },
  });

  return targetType === 'gift' ? getGiftAvailability(id) : getLocationAvailability(id);
}

/**
 * Guided "close business": stops sales at once (STOPPED_FOR_SALE, so every
 * voucher already bought keeps working) and returns what is outstanding, so
 * Admin can follow up. It never marks anything NOT_REDEEMABLE by itself.
 */
export async function closeBusiness({ locationId, reason, effect, actorId }) {
  const current = await getLocationAvailability(locationId);
  if (!current) return null;
  if (current.state === AVAILABILITY.NOT_REDEEMABLE) {
    throw serviceError('already_not_redeemable', 'This business is already not redeemable - nothing more to stop');
  }
  return setAvailability({
    targetType: 'location',
    id: locationId,
    state: AVAILABILITY.STOPPED_FOR_SALE,
    reason: reason?.trim() ? `Business closure: ${reason.trim()}` : '',
    effect: effect?.trim() || 'Sales stopped. Vouchers already bought stay redeemable until Admin decides otherwise.',
    actorId,
  });
}
