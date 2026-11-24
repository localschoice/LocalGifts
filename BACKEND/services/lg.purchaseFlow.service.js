/**
 * Universal Purchase Flow (client brief, 23 Nov 2026; migration 236).
 *
 *  - personalisation_mode: the choice made in the one purchase popup (guided | editor | none), stored on the checkout intent and frozen on
 *    the issued Gift. "none" (continue without Gift Reveal) is enforced HERE, server-side: no card, no message, no video (so no video fee).
 *  - reveal_share_token: Self Receive with a Gift Reveal gets a separate, shareable Reveal-only link. Its endpoint
 *    (GET /api/lg/reveal-share/:token) returns the Reveal texts and a code-free Gift summary only: never the secure Gift link, the QR
 *    code, the Gift code, the balance, claiming or any Gift management.
 *
 * Every read / write is its own statement and tolerates migration 236 not being applied yet (the checkout then behaves as before).
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { LG_PERSONALISATION_MODE, LG_PERSONALISATION_MODES, GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';

const missingColumn = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204' || /personalisation_mode|reveal_share_token/.test(error.message ?? ''));

/** Share tokens are 32 url-safe characters: a different shape from the 64-hex secure Gift token, so the two can never be confused. */
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
const newShareToken = () => crypto.randomBytes(24).toString('base64url');

/**
 * Validates `personalisation_mode` on a checkout body and, for "none", clears every personalisation field in the body itself, so the
 * create/update that follows can never store a card, message or video (or charge the video fee) on a purchase without Gift Reveal.
 * @returns {string|null} an error message, or null
 */
export function normalizePersonalisationBody(body) {
  const mode = body.personalisation_mode;
  if (mode === undefined || mode === null) return null;
  if (!LG_PERSONALISATION_MODES.includes(mode)) return `personalisation_mode must be one of: ${LG_PERSONALISATION_MODES.join(', ')}`;
  if (mode === LG_PERSONALISATION_MODE.NONE) {
    body.card_enabled = false;
    body.personal_message = null;
    body.video_message_url = null;
  }
  return null;
}

export async function saveIntentPersonalisationMode(intentId, mode) {
  if (!intentId || mode === undefined) return;
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update({ personalisation_mode: mode ?? null }).eq('id', intentId).eq('status', 'open');
  if (error && !missingColumn(error)) throw error;
}

export async function getIntentPersonalisationMode(intentId) {
  if (!intentId) return null;
  const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('personalisation_mode').eq('id', intentId).maybeSingle();
  if (missingColumn(error)) return null;
  if (error) throw error;
  return data?.personalisation_mode ?? null;
}

/**
 * Pay-time check (brief section 11: "validate the purchase route ... and final price before initiating payment"). A purchase without Gift
 * Reveal must carry no card, message or video; anything else is refused rather than charged.
 * @returns {{ code: string, message: string } | null}
 */
export function routeMismatch(mode, intent, card) {
  if (mode !== LG_PERSONALISATION_MODE.NONE) return null;
  if (intent.video_message_url || (intent.video_fee_cents ?? 0) > 0 || intent.personal_message || (card && card.card_enabled !== false)) {
    return { code: 'route_mismatch', message: 'This purchase is set to continue without Gift Reveal, but it still has a card, message or video. Please go back and choose again.' };
  }
  return null;
}

/** True when a Gift gets a Reveal-only share link: Self Receive, a Gift Reveal chosen and the card on. */
export function wantsShareLink({ isGift, mode, cardEnabled }) {
  return !isGift && mode !== LG_PERSONALISATION_MODE.NONE && cardEnabled !== false;
}

/**
 * At issue (webhook): freezes the popup choice on the Gift and, for Self Receive with a Gift Reveal, creates the Reveal-only share token.
 * Idempotent (an existing token is kept: a repeated payment notification never creates a second link). Never fatal for the purchase.
 * @returns {Promise<string|null>} the share token, when this Gift has one
 */
export async function attachPurchaseFlowToInstance(instanceId, intent, cardEnabled) {
  if (!instanceId || !intent?.id) return null;
  const mode = await getIntentPersonalisationMode(intent.id);
  const { data: current, error: readErr } = await supabaseAdmin.from('gift_instances').select('personalisation_mode, reveal_share_token').eq('id', instanceId).maybeSingle();
  if (missingColumn(readErr)) return null;
  if (readErr) throw readErr;
  const patch = {};
  if (mode && current?.personalisation_mode !== mode) patch.personalisation_mode = mode;
  let token = current?.reveal_share_token ?? null;
  if (!token && wantsShareLink({ isGift: !!intent.is_gift, mode, cardEnabled })) { token = newShareToken(); patch.reveal_share_token = token; }
  if (Object.keys(patch).length) {
    const { error } = await supabaseAdmin.from('gift_instances').update(patch).eq('id', instanceId);
    if (error && !missingColumn(error)) throw error;
  }
  return token;
}

/** The popup choice + share token of an issued Gift ({ mode: null, token: null } before migration 236 / for older Gifts). */
export async function getPurchaseFlowForInstance(instanceId) {
  if (!instanceId) return { mode: null, token: null };
  const { data, error } = await supabaseAdmin.from('gift_instances').select('personalisation_mode, reveal_share_token').eq('id', instanceId).maybeSingle();
  if (missingColumn(error)) return { mode: null, token: null };
  if (error) throw error;
  return { mode: data?.personalisation_mode ?? null, token: data?.reveal_share_token ?? null };
}

/** The share token of a Gift (only ever handed to someone who already holds the Gift's own secure link: the owner). */
export async function getShareTokenForInstance(instanceId) {
  if (!instanceId) return null;
  const { data, error } = await supabaseAdmin.from('gift_instances').select('reveal_share_token').eq('id', instanceId).maybeSingle();
  if (missingColumn(error)) return null;
  if (error) throw error;
  return data?.reveal_share_token ?? null;
}

// A Reveal is shown only for a Gift that is (or was) live; a refunded / cancelled Gift has nothing to show any more.
const SHAREABLE = [GIFT_INSTANCE_STATUS.DELIVERED, GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED, GIFT_INSTANCE_STATUS.REDEEMED, GIFT_INSTANCE_STATUS.EXPIRED, GIFT_INSTANCE_STATUS.DELIVERY_FAILED];

/**
 * The Gift behind a share token, with ONLY the columns a Reveal-only viewer may see. The secure token, Gift code, public Gift id,
 * redemption token, balance, expiry, emails and owner ids are deliberately not selected, so they cannot leak through this path.
 * @returns {Promise<{ state: 'not_found' } | { state: 'unavailable' } | { state: 'ok', row: object }>}
 */
export async function getRevealShareByToken(token) {
  if (!SHARE_TOKEN_RE.test(String(token ?? ''))) return { state: 'not_found' };
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      id, status, type, is_gift, buyer_name, sender_name, recipient_name, personal_message, video_message_url, occasion, value_cents,
      gift:gifts(title_nl, title_en),
      location:locations(name, city:cities(name)),
      payment:payments!gift_instances_payment_id_fkey(locale)
    `)
    .eq('reveal_share_token', token)
    .maybeSingle();
  if (missingColumn(error)) return { state: 'not_found' };
  if (error) throw error;
  if (!data || data.is_gift) return { state: 'not_found' };
  if (!SHAREABLE.includes(data.status)) return { state: 'unavailable' };
  return { state: 'ok', row: data };
}
