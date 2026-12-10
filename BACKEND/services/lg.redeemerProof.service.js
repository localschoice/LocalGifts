/**
 * services/lg.redeemerProof.service.js
 *
 * Haarlem pilot "Voor jou" (workstream D): fills gift_redemptions.verified_redeemer_profile_id (migration 268) on future successful
 * redemptions, only when the customer-side Gift status association proves who actually redeemed. The scanner and payment paths are
 * untouched and nobody has to log in: without proof the redemption simply stays anonymous (it still counts in every redemption total).
 *
 * Proof rule (all must hold, checked on the server):
 *   1. a signed-in customer session (server-verified token), never an email match;
 *   2. that customer owns the issued Gift through the existing secure relation used by My Gifts and the owner status route:
 *      the claimed recipient (recipient_profile_id) or the Self Receive buyer (is_gift = false AND buyer_profile_id). The buyer of a
 *      Gift for someone else never qualifies, nor does an order / buyer / recipient email;
 *   3. the call comes from that customer's own device while its live status watch (hooks/useRedemptionWatch.js, only armed while the
 *      Gift's QR / code is on screen) saw the redemption count rise;
 *   4. the redemption is a 'success' row committed at most REDEEMER_PROOF_WINDOW_MS before that call (the watch polls every 4 s, so a
 *      later call proves nothing about who stood at the counter);
 *   5. the row is not stamped yet: the first proof stays, nothing is overwritten and nothing before this code is ever guessed.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export const REDEEMER_PROOF_WINDOW_MS = 2 * 60 * 1000;

// Migration 268 not applied yet: the column does not exist, so there is nothing to stamp (feature off, never an error).
export const schemaMissing = (error) => ['42703', 'PGRST204', '42P01', 'PGRST205'].includes(error?.code)
  || /verified_redeemer_profile_id|lg_question_events|lg_contact_consent|lg_return_feedback/.test(error?.message ?? '');

const INSTANCE_FIELDS = 'id, type, status, location_id, is_gift, buyer_profile_id, recipient_profile_id, recipient_email';

/** The account that owns an issued Gift for the proof rule (same rule as getRedemptionStatusForOwner). */
export function isGiftOwner(instance, customerId) {
  if (!instance || !customerId) return false;
  if (instance.recipient_profile_id === customerId) return true;
  return instance.is_gift === false && instance.buyer_profile_id === customerId;
}

/** The sender of a Gift for someone else opening their own link (mirrors lg.redemptionStatus.service.js). */
export function isSenderView(instance, viewer) {
  return !!viewer
    && instance.is_gift === true
    && instance.buyer_profile_id === viewer.id
    && instance.recipient_profile_id !== viewer.id
    && (instance.recipient_email ?? '').trim().toLowerCase() !== (viewer.email ?? '').trim().toLowerCase();
}

export async function loadInstanceForOwner(instanceId, customerId) {
  const { data, error } = await supabaseAdmin.from('gift_instances').select(INSTANCE_FIELDS).eq('id', instanceId).maybeSingle();
  if (error) throw error;
  return isGiftOwner(data, customerId) ? data : null;
}

export async function loadInstanceByToken(token) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return null;
  const { data, error } = await supabaseAdmin.from('gift_instances').select(INSTANCE_FIELDS).eq('secure_token', token).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/**
 * Successful redemptions of one Gift committed within `windowMs` before `now`, newest first.
 * @returns {Promise<{rows: object[], stampable: boolean}>} stampable = migration 268's column exists
 */
export async function recentSuccessfulRedemptions(instanceId, { now = new Date(), windowMs = REDEEMER_PROOF_WINDOW_MS } = {}) {
  const since = new Date(now.getTime() - windowMs).toISOString();
  const base = (fields) => supabaseAdmin.from('gift_redemptions').select(fields)
    .eq('gift_instance_id', instanceId).eq('result', 'success').gte('redeemed_at', since);
  let stampable = true;
  let { data, error } = await base('id, location_id, redeemed_at, verified_redeemer_profile_id');
  if (error && schemaMissing(error)) {
    stampable = false;
    ({ data, error } = await base('id, location_id, redeemed_at'));
  }
  if (error) throw error;
  const rows = (data ?? []).filter((r) => new Date(r.redeemed_at).getTime() <= now.getTime() + 5000)
    .sort((a, b) => String(b.redeemed_at).localeCompare(String(a.redeemed_at)));
  return { rows, stampable };
}

/**
 * Applies the proof rule for the owner's device. Returns the ids it stamped (empty when nothing qualifies or 268 is not applied).
 * @param {object} p
 * @param {object} p.instance  the issued Gift (INSTANCE_FIELDS)
 * @param {string|null} p.customerId the signed-in customer, null for a guest
 */
export async function stampVerifiedRedeemer({ instance, customerId, now = new Date() }) {
  if (!isGiftOwner(instance, customerId)) return [];
  const { rows, stampable } = await recentSuccessfulRedemptions(instance.id, { now });
  if (!stampable) return [];
  const ids = rows.filter((r) => !r.verified_redeemer_profile_id).map((r) => r.id);
  if (!ids.length) return [];
  const { data, error } = await supabaseAdmin.from('gift_redemptions')
    .update({ verified_redeemer_profile_id: customerId })
    .in('id', ids)
    .is('verified_redeemer_profile_id', null) // first proof wins, never overwritten
    .select('id');
  if (error) {
    if (schemaMissing(error)) return [];
    throw error;
  }
  return (data ?? []).map((r) => r.id);
}
