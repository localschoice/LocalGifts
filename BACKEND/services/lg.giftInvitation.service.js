/**
 * services/lg.giftInvitation.service.js
 *
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026; migration 265).
 *
 *   Checkout   Step 2 offers two card types: 'card' (the existing Personal card) or 'invitation' (the approved Invite editor). The type and the
 *              Invitation draft are saved on the checkout intent (card_type, invitation_draft). Only the chosen type goes into the Gift.
 *   Pay        an Invitation must be complete (the same rules as a standalone invitation) and the buyer needs a LocalGifts account (the
 *              invitation is managed in My invitations, like every invitation).
 *   Issue      the webhook freezes the card type on the Gift and creates the invitation ONCE from the draft (lg_invitations kind 'gift',
 *              linked to the checkout and the Gift; the unique index on checkout_intent_id settles a repeated / concurrent notification).
 *   Reveal     the Gift's own Reveal (recipient link, Reveal-only share link) carries the invitation's public view, so it plays envelope ->
 *              front -> back -> "Bekijk de Gift". A cancelled invitation falls back to the neutral Reveal.
 *
 * The card type and RSVP never change ownership or redemption: nothing here writes is_gift, recipient, buyer, status, balance or any
 * credential of the Gift, and the invitation never receives one. Every statement tolerates migration 265 not being applied yet.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { LG_PERSONALISATION_MODE } from '../constants/localgifts.js';
import { sanitizeInvite, newToken, publicView } from './lg.invites.service.js';

export const CARD_TYPES = ['card', 'invitation'];
export const CARD_TYPE = Object.freeze({ CARD: 'card', INVITATION: 'invitation' });
export const INVITATION_DRAFT_MAX_BYTES = 20000;

const missing265 = (error) => !!error && (['42703', 'PGRST204', '42P01', 'PGRST205'].includes(error.code) || /card_type|invitation_draft|checkout_intent_id|gift_instance_id|\bkind\b/.test(error.message ?? ''));

/**
 * Validates `card_type` / `invitation_draft` on a checkout body (undefined = not sent, keep what is saved; null = clear).
 * @returns {string|null} an error message, or null
 */
export function normalizeCardTypeBody(body) {
  if (body.card_type !== undefined && body.card_type !== null && !CARD_TYPES.includes(body.card_type)) {
    return `card_type must be one of: ${CARD_TYPES.join(', ')}`;
  }
  if (body.invitation_draft !== undefined && body.invitation_draft !== null) {
    const d = body.invitation_draft;
    if (typeof d !== 'object' || Array.isArray(d)) return 'invitation_draft must be an object';
    if (Buffer.byteLength(JSON.stringify(d), 'utf8') > INVITATION_DRAFT_MAX_BYTES) return 'invitation_draft is too large';
  }
  // Only the selected card type goes into the Gift: an Invitation carries its own message, so no personal-card message, card texts or
  // video are saved with it (the Invite editor has no video yet, so no video fee either).
  if (body.card_type === CARD_TYPE.INVITATION) {
    body.personal_message = null;
    body.video_message_url = null;
    if (body.card_copy !== undefined) body.card_copy = null;
  }
  return null;
}

// ─── Self Receive checkout V3 (4 Dec 2026): a saved draft belongs to the purchase mode it was saved in ─────────────────────────────
// The draft is stamped 'self' (Self Receive) or 'gift' (Send as a Gift) by the server when it is saved. A draft made for one mode never
// becomes the invitation of a Gift paid in the other mode: only the mode and content confirmed for that order count. A draft from before
// this change has no stamp and counts for the mode the intent is in.
export const DRAFT_SCOPE = Object.freeze({ SELF: 'self', GIFT: 'gift' });
export const scopeFor = (isGift) => (isGift ? DRAFT_SCOPE.GIFT : DRAFT_SCOPE.SELF);
/** True when a saved draft may be used for a purchase that is (now) a gift (isGift) or Self Receive (!isGift). */
export function draftMatchesMode(draft, isGift) {
  const scope = draft && typeof draft === 'object' ? draft.scope : null;
  return scope !== DRAFT_SCOPE.SELF && scope !== DRAFT_SCOPE.GIFT ? true : scope === scopeFor(isGift);
}
/** The card type that counts for a purchase in this mode: an Invitation saved for the other mode counts as no card type. */
export function effectiveCardType(ct, isGift) {
  if (!ct?.card_type) return null;
  if (ct.card_type === CARD_TYPE.INVITATION && !draftMatchesMode(ct.invitation_draft, isGift)) return null;
  return ct.card_type;
}

/** Keeps only the fields an invitation has (the editor's own helper fields such as line ids are dropped; the Wishlist never applies). */
function storableDraft(d, scope = null) {
  if (!d) return null;
  const front = d.front && typeof d.front === 'object' ? d.front : {};
  return {
    ...(scope ? { scope } : {}),
    format_key: d.format_key ?? null,
    locale: d.locale === 'en' ? 'en' : 'nl',
    title: d.title ?? '',
    front: {
      mode: front.mode === 'photo' ? 'photo' : 'color',
      bg_color: front.bg_color ?? null,
      photo_url: front.photo_url ?? null,
      lines: Array.isArray(front.lines) ? front.lines.slice(0, 12).map((l) => ({ text: l?.text ?? '', font: l?.font ?? 'sans', size: l?.size ?? 24, color: l?.color ?? null })) : [],
    },
    message: d.message ?? '',
    sender_name: d.sender_name ?? '',
    event_date: d.event_date ?? '',
    start_time: d.start_time ?? '',
    end_time: d.end_time ?? '',
    address: d.address ?? '',
    lat: d.lat ?? null,
    lng: d.lng ?? null,
    place_name: d.place_name ?? '',
    location_note: d.location_note ?? '',
    emoji: d.emoji ?? null,
    rsvp_enabled: d.rsvp_enabled === true,
    rsvp_deadline: d.rsvp_deadline ?? '',
    rsvp_allow_guests: d.rsvp_allow_guests === true,
  };
}

/**
 * Saves the card type / draft on an open intent (only the keys present in the body). `isGift` = the purchase mode the intent is in after
 * this save: the draft is stamped with it (V3), so it is never used for the other mode.
 */
export async function saveIntentCardType(intentId, body, isGift = undefined) {
  if (!intentId) return;
  const patch = {};
  if (body.card_type !== undefined) patch.card_type = body.card_type ?? null;
  if (body.invitation_draft !== undefined) patch.invitation_draft = storableDraft(body.invitation_draft, isGift === undefined ? null : scopeFor(isGift));
  if (!Object.keys(patch).length) return;
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update(patch).eq('id', intentId).eq('status', 'open');
  if (error && !missing265(error)) throw error;
}

/** `available: false` = migration 265 is not applied yet (the checkout then offers only the Personal card). */
export async function getIntentCardType(intentId) {
  if (!intentId) return { available: false, card_type: null, invitation_draft: null };
  const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('card_type, invitation_draft').eq('id', intentId).maybeSingle();
  if (missing265(error)) return { available: false, card_type: null, invitation_draft: null };
  if (error) throw error;
  return { available: true, card_type: data?.card_type ?? null, invitation_draft: data?.invitation_draft ?? null };
}

/** The fields as they go out on every checkout-intent response. */
export async function cardTypeFields(intentId) {
  const r = await getIntentCardType(intentId).catch(() => ({ available: false, card_type: null, invitation_draft: null }));
  return { card_type: r.card_type, invitation_draft: r.invitation_draft, card_types_available: r.available, invitation_scope: r.invitation_draft?.scope ?? null };
}

/**
 * Self Receive checkout V3: true when this Self Receive purchase carries its own Invitation (shared by the buyer after payment). Such a
 * purchase sends no Reveal email, so it needs no Reveal recipient.
 */
export async function selfInvitationActive(intentId, { isGift, mode, cardEnabled }) {
  if (isGift || !intentId) return false;
  const ct = await getIntentCardType(intentId).catch(() => ({ available: false }));
  return !!ct.available && wantsInvitation({ cardType: effectiveCardType(ct, false), mode, cardEnabled });
}

/** True when this purchase carries an Invitation: the type chosen, a Gift Reveal chosen (not "none") and the card on. */
export function wantsInvitation({ cardType, mode, cardEnabled }) {
  return cardType === CARD_TYPE.INVITATION && mode !== LG_PERSONALISATION_MODE.NONE && cardEnabled !== false;
}

async function profileIdByEmail(email) {
  if (!email) return null;
  const { data } = await supabaseAdmin.from('profiles').select('id').eq('email', String(email).trim().toLowerCase()).maybeSingle();
  return data?.id ?? null;
}

/**
 * Pay-time check: an Invitation must be complete (title, a text line on the front, a photo when the photo design is chosen, the response
 * deadline not after the date) and owned by an account (it is managed in My invitations).
 * @returns {Promise<{ code: string, message: string } | null>}
 */
export async function invitationMissing({ intent, mode, cardEnabled }) {
  const ct = await getIntentCardType(intent.id);
  if (!ct.available || !wantsInvitation({ cardType: effectiveCardType(ct, !!intent.is_gift), mode, cardEnabled })) return null;
  try {
    const row = sanitizeInvite(ct.invitation_draft ?? {});
    if (!row.front.lines.some((l) => l.text?.trim())) throw Object.assign(new Error('Add at least one text line to the front of your invitation.'), { code: 'lines_required' });
  } catch (err) {
    return { code: 'invitation_incomplete', reason: err.code ?? null, message: 'Please complete your invitation (title and the front of the card) before paying.' };
  }
  const owner = intent.buyer_profile_id ?? await profileIdByEmail(intent.buyer_email);
  if (!owner) return { code: 'invitation_account_required', message: 'Sign in to send your Gift with an invitation: you manage it in My invitations.' };
  return null;
}

/**
 * At issue (webhook): freezes the card type on the Gift and, for an Invitation, creates the invitation from the saved draft, ONCE.
 * Idempotent: an invitation that already exists for this checkout (or this Gift) is returned as it is; a concurrent second insert loses on
 * the unique index and reads the winner. Never fatal for the purchase (the caller logs); never touches the Gift's ownership.
 * @param instance  { id, buyer_profile_id }
 * @param intent    the checkout intent row
 * @returns {Promise<{ card_type: string|null, invitation_id: string|null }>}
 */
export async function attachCardTypeToInstance(instance, intent, { mode, cardEnabled } = {}) {
  if (!instance?.id || !intent?.id) return { card_type: null, invitation_id: null };
  const ct = await getIntentCardType(intent.id);
  if (!ct.available) return { card_type: null, invitation_id: null };
  // V3: a draft saved for the other purchase mode (Self Receive vs Send as a Gift) never becomes this Gift's invitation
  const savedType = effectiveCardType(ct, !!intent.is_gift);
  const invitation = wantsInvitation({ cardType: savedType, mode, cardEnabled });
  const cardType = invitation ? CARD_TYPE.INVITATION : (savedType ? CARD_TYPE.CARD : null);
  if (cardType) {
    const { error } = await supabaseAdmin.from('gift_instances').update({ card_type: cardType }).eq('id', instance.id).is('card_type', null);
    if (error && !missing265(error)) throw error;
  }
  if (!invitation) return { card_type: cardType, invitation_id: null };

  const existing = await findGiftInvitation({ intentId: intent.id, instanceId: instance.id });
  if (existing) return { card_type: cardType, invitation_id: existing.id };

  const owner = instance.buyer_profile_id ?? intent.buyer_profile_id ?? await profileIdByEmail(intent.buyer_email);
  if (!owner) return { card_type: cardType, invitation_id: null }; // refused at pay; a guest order that slipped through keeps the neutral Reveal
  let row;
  try {
    row = sanitizeInvite(ct.invitation_draft ?? {});
  } catch {
    return { card_type: cardType, invitation_id: null };
  }
  const { data, error } = await supabaseAdmin
    .from('lg_invitations')
    .insert({ ...row, customer_id: owner, token: newToken(), status: 'active', kind: 'gift', checkout_intent_id: intent.id, gift_instance_id: instance.id })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      const winner = await findGiftInvitation({ intentId: intent.id, instanceId: instance.id });
      return { card_type: cardType, invitation_id: winner?.id ?? null };
    }
    if (missing265(error)) return { card_type: cardType, invitation_id: null };
    throw error;
  }
  return { card_type: cardType, invitation_id: data.id };
}

async function findGiftInvitation({ intentId, instanceId }) {
  for (const [col, val] of [['checkout_intent_id', intentId], ['gift_instance_id', instanceId]]) {
    if (!val) continue;
    const { data, error } = await supabaseAdmin.from('lg_invitations').select('id').eq(col, val).maybeSingle();
    if (missing265(error)) return null;
    if (error) throw error;
    if (data) return data;
  }
  return null;
}

/**
 * Self Receive checkout V3: the link token of the buyer's own Gift-linked invitation, so the thank-you page can offer the existing invitation
 * sharing (WhatsApp / copy link). Only for an active invitation; only handed to the buyer of a Self Receive Gift (the caller checks).
 */
export async function invitationTokenForInstance(instanceId) {
  if (!instanceId) return null;
  const { data, error } = await supabaseAdmin.from('lg_invitations').select('token, title, status').eq('gift_instance_id', instanceId).maybeSingle();
  if (missing265(error) || !data || data.status === 'cancelled') return null;
  if (error) throw error;
  return data.token ? { token: data.token, title: data.title ?? '' } : null;
}

/**
 * The invitation of a Gift as its Reveal shows it: the public view (never the organiser's account) plus its link token, so the person who
 * opens the Reveal can also respond. null when the Gift has no (active) invitation: the Reveal is then the neutral one.
 */
export async function invitationForInstance(instanceId) {
  if (!instanceId) return null;
  const { data: g, error: gErr } = await supabaseAdmin.from('gift_instances').select('card_type').eq('id', instanceId).maybeSingle();
  if (missing265(gErr) || !g || g.card_type !== CARD_TYPE.INVITATION) return null;
  if (gErr) throw gErr;
  const { data: inv, error } = await supabaseAdmin
    .from('lg_invitations')
    .select('id, token, format_key, locale, title, front, message, sender_name, event_date, start_time, end_time, address, lat, lng, place_name, location_note, emoji, rsvp_enabled, rsvp_deadline, rsvp_allow_guests, status, updated_at, kind, gift_instance_id')
    .eq('gift_instance_id', instanceId)
    .maybeSingle();
  if (missing265(error) || !inv || inv.status === 'cancelled') return null;
  if (error) throw error;
  const view = await publicView(inv);
  return { ...view, gift: null, token: inv.token }; // the Reveal shows its own Gift (the recipient's real one, or the code-free preview)
}
