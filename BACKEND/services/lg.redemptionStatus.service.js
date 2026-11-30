/**
 * services/lg.redemptionStatus.service.js
 *
 * Additional task #3 (30 Nov 2026, "Redemption Confirmation"): while the customer shows the QR / code, their screen asks every few
 * seconds whether a redemption was committed for that Gift, so it can show the success screen and the updated Gift journey.
 *
 * Deliberately small: this answers ONLY the redemption state of one Gift (status, the money left and the successful uses), never the
 * code, QR, message, names, emails or anything about the business. A Surprise (offer) carries no amounts at all, so its value is
 * never exposed to a recipient through this route.
 *
 * Two ways in:
 *   - the signed-in owner, by instance id (same ownership rule as My Gifts: self purchase or claimed recipient);
 *   - the Gift link holder, by secure_token. A scheduled Gift stays a surprise (null = 404) and the sender opening their own link
 *     gets nothing (`not_holder`), exactly like the voucher view of that link.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';

const STATUS_FIELDS = 'id, type, status, value_cents, balance_cents';

/** Successful uses, oldest first. Offer amounts are dropped (a Surprise has no money value on the customer side). */
async function listUses(instanceId, isOffer) {
  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('redeemed_at, amount_cents, balance_after_cents')
    .eq('gift_instance_id', instanceId)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    redeemed_at: r.redeemed_at,
    amount_cents: isOffer ? null : r.amount_cents ?? null,
    balance_after_cents: isOffer ? null : r.balance_after_cents ?? null,
  }));
}

/** The one public shape. Exported for tests. */
export function toRedemptionStatus(instance, uses) {
  const isOffer = instance.type === 'offer';
  return {
    status: instance.status,
    type: instance.type,
    value_cents: isOffer ? null : instance.value_cents ?? null,
    balance_cents: isOffer ? null : instance.balance_cents ?? null,
    redemption_count: uses.length,
    last_redemption: uses.length ? uses[uses.length - 1] : null,
    redemptions: uses,
  };
}

/**
 * @returns {Promise<object|null>} null when the customer does not own this Gift
 */
export async function getRedemptionStatusForOwner(instanceId, customerId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(STATUS_FIELDS)
    .eq('id', instanceId)
    .or(`and(is_gift.eq.false,buyer_profile_id.eq.${customerId}),recipient_profile_id.eq.${customerId}`)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return toRedemptionStatus(data, await listUses(data.id, data.type === 'offer'));
}

/**
 * @param {string} token the Gift link's secure_token
 * @param {() => Promise<{id: string, email: string|null}|null>} resolveViewer the signed-in customer, if any; only asked for a gift
 *   that has a buyer account (the one case where the viewer could be its sender), so a guest poll costs no auth lookup
 * @returns {Promise<{status: object}|{error: 'not_found'|'not_holder'}>}
 */
export async function getRedemptionStatusByToken(token, resolveViewer = async () => null) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return { error: 'not_found' };
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`${STATUS_FIELDS}, is_gift, buyer_profile_id, recipient_profile_id, recipient_email`)
    .eq('secure_token', token)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.status === GIFT_INSTANCE_STATUS.SCHEDULED) return { error: 'not_found' };
  const viewer = data.is_gift === true && data.buyer_profile_id ? await resolveViewer() : null;
  const viewerIsSender = !!viewer
    && data.is_gift === true
    && data.buyer_profile_id === viewer.id
    && data.recipient_profile_id !== viewer.id
    && (data.recipient_email ?? '').trim().toLowerCase() !== (viewer.email ?? '').trim().toLowerCase();
  if (viewerIsSender) return { error: 'not_holder' };
  return { status: toRedemptionStatus(data, await listUses(data.id, data.type === 'offer')) };
}
