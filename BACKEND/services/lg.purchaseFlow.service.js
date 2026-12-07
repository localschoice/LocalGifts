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
import { sendLgRevealShareEmail } from '../lib/email.js';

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
export async function attachPurchaseFlowToInstance(instanceId, intent, cardEnabled, { invitation = false } = {}) {
  if (!instanceId || !intent?.id) return null;
  const mode = await getIntentPersonalisationMode(intent.id);
  const { data: current, error: readErr } = await supabaseAdmin.from('gift_instances').select('personalisation_mode, reveal_share_token').eq('id', instanceId).maybeSingle();
  if (missingColumn(readErr)) return null;
  if (readErr) throw readErr;
  const patch = {};
  if (mode && current?.personalisation_mode !== mode) patch.personalisation_mode = mode;
  let token = current?.reveal_share_token ?? null;
  const shareable = wantsShareLink({ isGift: !!intent.is_gift, mode, cardEnabled });
  if (!token && shareable) { token = newShareToken(); patch.reveal_share_token = token; }
  if (Object.keys(patch).length) {
    const { error } = await supabaseAdmin.from('gift_instances').update(patch).eq('id', instanceId);
    if (error && !missingColumn(error)) throw error;
  }
  // 30 Nov 2026 (migration 254): the person the buyer wants to show the Reveal to, frozen on the Gift (never an owner).
  // V3 (4 Dec 2026): a Self Receive Invitation is shared by the buyer after payment; nobody gets a Reveal email for it.
  if (shareable && !invitation) await copyRevealRecipientToInstance(instanceId, intent.id);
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

// ── Receive Yourself + optional Gift Reveal sent to another person (checkout brief 02, 30 Nov 2026; migration 254) ────────────────────
//
// The buyer keeps the Gift. When a Gift Reveal is added, Step 3 collects the Reveal recipient's name + email; after payment that person
// gets ONE email with the Reveal-only link above. They never receive the secure Gift link, the QR code or the Gift code, and their email
// is kept apart from recipient_email (which means "owner" and is used for claiming). Every statement tolerates migration 254 missing.

const missing254 = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204' || /reveal_recipient|reveal_share_sent_at|reveal_share_opened_at/.test(error.message ?? ''));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const REVEAL_RECIPIENT_NAME_MAX = 80;

/**
 * True when Step 3 asks for a Reveal recipient: Self Receive with a chosen Gift Reveal (guided / editor) and the card on.
 * Self Receive checkout V3 (4 Dec 2026): not for an Invitation (`invitation: true`) - the buyer shares it after payment, nobody is emailed.
 */
export function needsRevealRecipient({ isGift, mode, cardEnabled, invitation = false }) {
  return !isGift && !invitation && (mode === LG_PERSONALISATION_MODE.GUIDED || mode === LG_PERSONALISATION_MODE.EDITOR) && cardEnabled !== false;
}

/**
 * Validates and normalises `reveal_recipient_name` / `reveal_recipient_email` on a checkout body (undefined = not sent, keep what is saved;
 * null or '' = clear). The email is lowercased, the name trimmed. @returns {string|null} an error message, or null
 */
export function normalizeRevealRecipientBody(body) {
  if (body.reveal_recipient_email !== undefined) {
    const email = typeof body.reveal_recipient_email === 'string' ? body.reveal_recipient_email.trim().toLowerCase() : null;
    if (email && (email.length > 254 || !EMAIL_RE.test(email))) return 'reveal_recipient_email must be a valid email address';
    body.reveal_recipient_email = email || null;
  }
  if (body.reveal_recipient_name !== undefined) {
    const name = typeof body.reveal_recipient_name === 'string' ? body.reveal_recipient_name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ') : null;
    if (name && name.length > REVEAL_RECIPIENT_NAME_MAX) return `reveal_recipient_name can be at most ${REVEAL_RECIPIENT_NAME_MAX} characters`;
    body.reveal_recipient_name = name || null;
  }
  return null;
}

/**
 * Saves the Reveal recipient on an open intent. A purchase that is (now) a gift to someone else, or without Gift Reveal, keeps no Reveal
 * recipient at all, whatever the body says. Call it AFTER saveIntentPersonalisationMode so the saved choice is the one that counts.
 */
export async function saveIntentRevealRecipient(intentId, body, isGift, { invitation = false } = {}) {
  if (!intentId) return;
  const mode = await getIntentPersonalisationMode(intentId);
  const allowed = needsRevealRecipient({ isGift, mode, cardEnabled: body.card_enabled, invitation });
  let patch;
  if (!allowed) patch = { reveal_recipient_name: null, reveal_recipient_email: null };
  else {
    patch = {};
    if (body.reveal_recipient_name !== undefined) patch.reveal_recipient_name = body.reveal_recipient_name;
    if (body.reveal_recipient_email !== undefined) patch.reveal_recipient_email = body.reveal_recipient_email;
    if (!Object.keys(patch).length) return;
  }
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update(patch).eq('id', intentId).eq('status', 'open');
  if (error && !missing254(error)) throw error;
}

/** The Reveal recipient saved on an intent. `available: false` = migration 254 is not applied yet (nothing is required then). */
export async function getIntentRevealRecipient(intentId) {
  if (!intentId) return { available: false, name: null, email: null };
  const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('reveal_recipient_name, reveal_recipient_email').eq('id', intentId).maybeSingle();
  if (missing254(error)) return { available: false, name: null, email: null };
  if (error) throw error;
  return { available: true, name: data?.reveal_recipient_name ?? null, email: data?.reveal_recipient_email ?? null };
}

/** The two fields as they go out on every checkout-intent response. */
export async function revealRecipientFields(intentId) {
  const r = await getIntentRevealRecipient(intentId).catch(() => ({ name: null, email: null }));
  return { reveal_recipient_name: r.name, reveal_recipient_email: r.email };
}

/**
 * Pay-time check: Self Receive with a Gift Reveal needs the Reveal recipient's name and a valid email (implementation notes, 30 Nov 2026).
 * @returns {{ code: string, message: string } | null}
 */
export function revealRecipientMissing({ isGift, mode, cardEnabled, recipient, invitation = false }) {
  if (!recipient?.available || !needsRevealRecipient({ isGift, mode, cardEnabled, invitation })) return null;
  if (!recipient.name || !recipient.email || !EMAIL_RE.test(recipient.email)) {
    return { code: 'reveal_recipient_required', message: 'Please fill in the name and email of the person who gets the Gift Reveal.' };
  }
  return null;
}

async function copyRevealRecipientToInstance(instanceId, intentId) {
  const r = await getIntentRevealRecipient(intentId);
  if (!r.available || (!r.name && !r.email)) return;
  const { error } = await supabaseAdmin.from('gift_instances')
    .update({ reveal_recipient_name: r.name, reveal_recipient_email: r.email })
    .eq('id', instanceId).eq('is_gift', false);
  if (error && !missing254(error)) throw error;
}

/**
 * After payment: emails the Reveal-only link to the Reveal recipient, ONCE. The row is claimed first (reveal_share_sent_at set only while
 * it is still empty), so a repeated or concurrent payment notification can never send a second email; a failed send releases the claim
 * so a later run may try again. Never sends for a Gift to someone else, without a share link, or for a refunded / cancelled Gift.
 * @returns {Promise<'sent'|'already_sent'|'not_applicable'>}
 */
export async function deliverRevealShareEmail(instanceId, { locale = 'nl' } = {}) {
  if (!instanceId) return 'not_applicable';
  const { data: g, error } = await supabaseAdmin.from('gift_instances')
    .select('id, status, is_gift, reveal_share_token, reveal_recipient_name, reveal_recipient_email, reveal_share_sent_at, sender_name, buyer_name, occasion')
    .eq('id', instanceId).maybeSingle();
  if (missing254(error) || missingColumn(error)) return 'not_applicable';
  if (error) throw error;
  if (!g || g.is_gift !== false || !g.reveal_share_token || !g.reveal_recipient_email || !SHAREABLE.includes(g.status)) return 'not_applicable';
  if (g.reveal_share_sent_at) return 'already_sent';
  const sentAt = new Date().toISOString();
  const { data: claimed, error: claimErr } = await supabaseAdmin.from('gift_instances')
    .update({ reveal_share_sent_at: sentAt }).eq('id', instanceId).is('reveal_share_sent_at', null).select('id');
  if (claimErr) throw claimErr;
  if (!claimed?.length) return 'already_sent';
  try {
    await sendLgRevealShareEmail({
      to: g.reveal_recipient_email,
      recipientName: g.reveal_recipient_name,
      senderName: g.sender_name ?? g.buyer_name ?? null,
      shareToken: g.reveal_share_token,
      occasion: g.occasion ?? null,
      locale: locale === 'en' ? 'en' : 'nl',
      idempotencyKey: `lg-reveal-share:${instanceId}`,
    });
  } catch (err) {
    await supabaseAdmin.from('gift_instances').update({ reveal_share_sent_at: null }).eq('id', instanceId).eq('reveal_share_sent_at', sentAt);
    throw err;
  }
  return 'sent';
}

/**
 * The Reveal recipient opened the link from their email (the app sends ?via=email, so the buyer's own views never count). Only the Reveal
 * is marked; the Gift's own revealed_at / delivered_at / status stay untouched. First opening only.
 */
export async function markRevealShareOpened(token) {
  if (!SHARE_TOKEN_RE.test(String(token ?? ''))) return false;
  const { data, error } = await supabaseAdmin.from('gift_instances')
    .update({ reveal_share_opened_at: new Date().toISOString() })
    .eq('reveal_share_token', token).eq('is_gift', false).not('reveal_share_sent_at', 'is', null).is('reveal_share_opened_at', null)
    .select('id');
  if (missing254(error) || missingColumn(error)) return false;
  if (error) throw error;
  return !!data?.length;
}

/** What the owner sees about their Reveal email (null when none was asked for). */
export async function getRevealShareDelivery(instanceId) {
  if (!instanceId) return null;
  const { data, error } = await supabaseAdmin.from('gift_instances')
    .select('reveal_recipient_name, reveal_recipient_email, reveal_share_sent_at, reveal_share_opened_at').eq('id', instanceId).maybeSingle();
  if (missing254(error)) return null;
  if (error) throw error;
  if (!data?.reveal_recipient_email) return null;
  return { recipient_name: data.reveal_recipient_name ?? null, sent_at: data.reveal_share_sent_at ?? null, opened_at: data.reveal_share_opened_at ?? null };
}
