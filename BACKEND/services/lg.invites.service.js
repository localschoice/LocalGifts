/**
 * services/lg.invites.service.js
 *
 * Invite V2 FINAL (client package 1 Dec 2026, migration 264): free personal invitations.
 *   Organiser (signed-in customer): create / edit / cancel own invitations, see and correct / delete the responses, enable the Wishlist.
 *     Every owner call is scoped to req.customer.customerId; another account's invitation is the same 404 as an unknown one.
 *   Guest (no account): opens the invitation through its unguessable token; when RSVP is on, responds with a name, Yes / Maybe / No,
 *     the number of people (only when additional guests are allowed) and an optional note. The response is edited through a personal
 *     edit token that only the guest's device holds (we store its SHA-256 hash); editing updates the same row, never a new one.
 *   Closing: new responses close after the deadline day (Europe/Amsterdam) and once the event day has passed; ALL responses (also edits)
 *     close when the invitation is cancelled.
 *   Public payload: never the organiser's account id, email or the responses of others.
 *   Wishlist: services/lg.inviteWishlist.service.js (per-invitation links on top of the Wishlist V3 share).
 */
import { createHash, randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabasePaging.js';
import { INVITE_FORMATS } from '../constants/inviteFormats.js';
import { getInviteWishlistState, revokeInviteWishlistLinks } from './lg.inviteWishlist.service.js';

export const MAX_LINES = 6;
export const MAX_GUESTS = 20;
export const FONTS = ['script', 'serif', 'italic', 'sans'];
export const EMOJIS = ['❤️', '🎉', '🎂', '🎁', '🥂', '🍽️', '☕', '🌸', '⭐', '🎈'];
export const RSVP_STATUSES = ['yes', 'maybe', 'no'];
const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const TZ = 'Europe/Amsterdam';

const INVITE_FIELDS = 'id, customer_id, token, format_key, locale, title, front, message, sender_name, event_date, start_time, end_time, address, lat, lng, place_name, location_note, emoji, rsvp_enabled, rsvp_deadline, rsvp_allow_guests, status, cancelled_at, created_at, updated_at';
// V9 (3 Dec 2026, migration 265): a Gift-linked invitation. Read with the base fields when 265 is not applied yet (every row is standalone).
const KIND_FIELDS = 'kind, gift_instance_id';
const missing265 = (error) => !!error && (['42703', 'PGRST204'].includes(error.code) || /\b(kind|gift_instance_id|checkout_intent_id)\b/.test(error.message ?? ''));
/** Runs a lg_invitations select with the V9 columns, falling back to the base columns before migration 265. */
async function selectInvites(build) {
  const first = await build(`${INVITE_FIELDS}, ${KIND_FIELDS}`);
  if (!missing265(first.error)) return first;
  return build(INVITE_FIELDS);
}
export const isGiftLinked = (inv) => inv?.kind === 'gift';
const RESPONSE_FIELDS = 'id, invitation_id, name, status, guests, note, created_at, updated_at';

function serviceError(status, code, message, extra) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

function isMissingSchema(error) {
  if (!error) return false;
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code)) return true;
  return /lg_invit/.test(error.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message ?? '');
}
const unavailable = () => serviceError(503, 'invites_unavailable', 'Invitations are not available yet');

export const newToken = () => randomBytes(32).toString('base64url'); // 256 bits
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

// ─── RSVP retention (client 28 Dec 2026) ─────────────────────────────────────────────────────────────────────────────────────────
// Responses to an invitation WITHOUT an event date are kept at most 12 months (from when they were given). Earlier when no longer
// needed: 30 days after the event date, and 30 days after the organiser cancels. Deleting the invitation removes them at once (cascade).
// Shown to guests on the invitation page (rsvp.retention) and to the organiser next to the RSVP switch.
export const RSVP_RETENTION = Object.freeze({ undated_months: 12, after_event_days: 30, after_cancel_days: 30 });

const addDays = (ymd, days) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/** The retention rule shown with an invitation's RSVP: until 30 days after the event, or at most 12 months without a date. */
export function rsvpRetention(inv) {
  return inv.event_date
    ? { kind: 'after_event', days: RSVP_RETENTION.after_event_days, until: addDays(inv.event_date, RSVP_RETENTION.after_event_days) }
    : { kind: 'undated', months: RSVP_RETENTION.undated_months };
}

/**
 * Daily cleanup: deletes the RSVP responses that passed their retention (see RSVP_RETENTION). Returns the counts per rule.
 * `now` is injectable for tests.
 */
export async function purgeExpiredRsvpResponses(now = new Date()) {
  const today = todayNL(now);
  const eventCutoff = addDays(today, -RSVP_RETENTION.after_event_days); // event_date before this = more than 30 days ago
  const cancelCutoff = new Date(now.getTime() - RSVP_RETENTION.after_cancel_days * 86400000).toISOString();
  const undatedCutoff = new Date(now); undatedCutoff.setUTCMonth(undatedCutoff.getUTCMonth() - RSVP_RETENTION.undated_months);
  const ids = async (build) => (await fetchAllRows(() => build(supabaseAdmin.from('lg_invitations').select('id')))).map((r) => r.id);
  const removeFor = async (invitationIds, extra = (q) => q) => {
    let removed = 0;
    for (let i = 0; i < invitationIds.length; i += 200) {
      const { data, error } = await extra(supabaseAdmin.from('lg_invitation_responses').delete().in('invitation_id', invitationIds.slice(i, i + 200))).select('id');
      if (error) throw error;
      removed += data?.length ?? 0;
    }
    return removed;
  };
  const afterEvent = await removeFor(await ids((q) => q.not('event_date', 'is', null).lt('event_date', eventCutoff)));
  const afterCancel = await removeFor(await ids((q) => q.not('cancelled_at', 'is', null).lt('cancelled_at', cancelCutoff)));
  const undated = await removeFor(await ids((q) => q.is('event_date', null)), (q) => q.lt('created_at', undatedCutoff.toISOString()));
  return { after_event: afterEvent, after_cancel: afterCancel, undated, total: afterEvent + afterCancel + undated };
}

/** Today in the Netherlands as YYYY-MM-DD (deadline / event-day comparisons). `now` is injectable for tests. */
export function todayNL(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// ─── Validation ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const str = (v, max) => {
  if (v == null) return null;
  if (typeof v !== 'string') throw serviceError(400, 'invalid_request', 'Invalid text field');
  const s = v.replace(/\r\n?/g, '\n').trim();
  if (!s) return null;
  if (s.length > max) throw serviceError(400, 'text_too_long', `Text exceeds ${max} characters`);
  return s;
};
const oneLine = (v, max) => {
  const s = str(v, max);
  return s ? s.replace(/\s*\n\s*/g, ' ') : s;
};

function validDate(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(`${v}T12:00:00Z`))) throw serviceError(400, 'invalid_date', 'Invalid date');
  return v;
}
function validTime(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !TIME_RE.test(v)) throw serviceError(400, 'invalid_time', 'Invalid time');
  return v;
}

/** Only https URLs on our own Supabase storage are accepted as a card photo (no arbitrary hotlinks in the OG image or the card). */
function validPhotoUrl(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > 600) throw serviceError(400, 'invalid_photo', 'Invalid photo');
  let u;
  try { u = new URL(v); } catch { throw serviceError(400, 'invalid_photo', 'Invalid photo'); }
  const base = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).host : null;
  if (u.protocol !== 'https:' || !base || u.host !== base || !u.pathname.includes('/storage/v1/object/public/location-images/invites/')) {
    throw serviceError(400, 'invalid_photo', 'Invalid photo');
  }
  return u.toString();
}

export function sanitizeFront(front) {
  if (front == null || typeof front !== 'object' || Array.isArray(front)) throw serviceError(400, 'invalid_front', 'The card front is required');
  const mode = front.mode === 'photo' ? 'photo' : 'color';
  const bg = typeof front.bg_color === 'string' && HEX_RE.test(front.bg_color) ? front.bg_color : '#F7F1E8';
  const photo = validPhotoUrl(front.photo_url);
  if (mode === 'photo' && !photo) throw serviceError(400, 'photo_required', 'Upload a photo or choose a background colour');
  if (!Array.isArray(front.lines) || front.lines.length > MAX_LINES) throw serviceError(400, 'too_many_lines', `At most ${MAX_LINES} text lines`);
  const lines = front.lines.map((l) => {
    if (!l || typeof l !== 'object') throw serviceError(400, 'invalid_front', 'Invalid text line');
    const text = typeof l.text === 'string' ? l.text.replace(/\s*\n\s*/g, ' ').slice(0, 60) : '';
    const font = FONTS.includes(l.font) ? l.font : 'sans';
    const size = Math.round(Number(l.size));
    return { text, font, size: Number.isFinite(size) ? Math.min(72, Math.max(10, size)) : 24, color: typeof l.color === 'string' && HEX_RE.test(l.color) ? l.color : '#3A1F1D' };
  });
  return { mode, bg_color: bg, photo_url: photo, lines };
}

/** Builds the stored row from a create / update body (all fields; partial updates merge over the current row first). */
export function sanitizeInvite(body) {
  const b = body ?? {};
  const title = oneLine(b.title, 120);
  if (!title) throw serviceError(400, 'title_required', 'A title is required');
  const lat = b.lat == null || b.lat === '' ? null : Number(b.lat);
  const lng = b.lng == null || b.lng === '' ? null : Number(b.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const address = str(b.address, 300);
  const emoji = b.emoji == null || b.emoji === '' ? null : b.emoji;
  if (emoji != null && !EMOJIS.includes(emoji)) throw serviceError(400, 'invalid_emoji', 'Choose one of the ten emoji');
  const deadline = validDate(b.rsvp_deadline);
  const eventDate = validDate(b.event_date);
  const rsvp = b.rsvp_enabled === true;
  if (rsvp && deadline && eventDate && deadline > eventDate) throw serviceError(400, 'deadline_after_event', 'The response deadline is after the event');
  return {
    format_key: typeof b.format_key === 'string' && /^[a-z0-9_]{2,40}$/.test(b.format_key) ? b.format_key : null,
    locale: b.locale === 'en' ? 'en' : 'nl',
    title,
    front: sanitizeFront(b.front),
    message: str(b.message, 600),
    sender_name: oneLine(b.sender_name, 60),
    event_date: eventDate,
    start_time: validTime(b.start_time),
    end_time: validTime(b.end_time),
    address,
    lat: address && hasCoords ? lat : null,
    lng: address && hasCoords ? lng : null,
    place_name: oneLine(b.place_name, 100),
    location_note: oneLine(b.location_note, 100),
    emoji,
    rsvp_enabled: rsvp,
    rsvp_deadline: rsvp ? deadline : null,
    rsvp_allow_guests: rsvp && b.rsvp_allow_guests === true,
  };
}

// ─── Derived state ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** active | past | cancelled. Past = the event day is over (Europe/Amsterdam). */
export function lifecycle(inv, now = new Date()) {
  if (inv.status === 'cancelled') return 'cancelled';
  if (inv.event_date && inv.event_date < todayNL(now)) return 'past';
  return 'active';
}

/**
 * Whether a guest may respond now.
 * @returns {{ new: boolean, edit: boolean, reason: null|'disabled'|'cancelled'|'deadline'|'past' }}
 */
export function rsvpWindow(inv, now = new Date()) {
  if (!inv.rsvp_enabled) return { new: false, edit: false, reason: 'disabled' };
  if (inv.status === 'cancelled') return { new: false, edit: false, reason: 'cancelled' };
  const today = todayNL(now);
  if (inv.event_date && inv.event_date < today) return { new: false, edit: false, reason: 'past' };
  if (inv.rsvp_deadline && inv.rsvp_deadline < today) return { new: false, edit: true, reason: 'deadline' };
  return { new: true, edit: true, reason: null };
}

/** Totals by status + confirmed people (each Yes counts its number of people when guests are allowed, otherwise 1). */
export function responseTotals(responses, allowGuests) {
  const t = { yes: 0, maybe: 0, no: 0, total: 0, confirmed_guests: 0 };
  for (const r of responses) {
    if (!RSVP_STATUSES.includes(r.status)) continue;
    t[r.status] += 1;
    t.total += 1;
    if (r.status === 'yes') t.confirmed_guests += allowGuests ? Math.max(1, Number(r.guests) || 1) : 1;
  }
  return t;
}

const ownerShape = (inv, responses, wishlist, now) => ({
  ...inv,
  customer_id: undefined,
  lifecycle: lifecycle(inv, now),
  rsvp_window: rsvpWindow(inv, now),
  rsvp_retention: rsvpRetention(inv),
  totals: responseTotals(responses, inv.rsvp_allow_guests),
  wishlist,
});

// ─── Format library ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function listFormats() {
  const { data, error } = await supabaseAdmin
    .from('lg_invite_formats')
    .select('key, sort_order, featured, emoji, bg_color, label_nl, label_en, tags, lines_nl, lines_en, message_nl, message_en, active')
    .eq('active', true)
    .order('sort_order', { ascending: true });
  if (error && !isMissingSchema(error)) throw error;
  const rows = !error && data?.length ? data : INVITE_FORMATS;
  return [...rows].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(({ active, ...f }) => f); // eslint-disable-line no-unused-vars
}

// ─── Organiser ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function loadOwn(customerId, id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw serviceError(404, 'not_found', 'Invitation not found');
  const { data, error } = await selectInvites((f) => supabaseAdmin.from('lg_invitations').select(f).eq('id', id).eq('customer_id', customerId).maybeSingle());
  if (error) {
    if (isMissingSchema(error)) throw unavailable();
    throw error;
  }
  if (!data) throw serviceError(404, 'not_found', 'Invitation not found');
  return data;
}

async function listResponses(invitationIds) {
  if (!invitationIds.length) return [];
  const { data, error } = await supabaseAdmin.from('lg_invitation_responses').select(RESPONSE_FIELDS).in('invitation_id', invitationIds).order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

export async function listMyInvites(customerId, now = new Date()) {
  const { data, error } = await selectInvites((f) => supabaseAdmin.from('lg_invitations').select(f).eq('customer_id', customerId).order('created_at', { ascending: false }));
  if (error) {
    if (isMissingSchema(error)) return { invites: [], available: false };
    throw error;
  }
  const invites = (data ?? []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const responses = await listResponses(invites.map((i) => i.id));
  return {
    available: true,
    invites: invites.map((inv) => {
      const mine = responses.filter((r) => r.invitation_id === inv.id);
      return { ...ownerShape(inv, mine, undefined, now), front: inv.front, wishlist: undefined, kind: inv.kind ?? 'standalone', gift_instance_id: undefined };
    }),
  };
}

export async function getMyInvite(customerId, id, now = new Date()) {
  const inv = await loadOwn(customerId, id);
  const responses = await listResponses([inv.id]);
  // V9: a Gift-linked invitation never shows a Wishlist (brief section 9); its Gift is shown code-free, the transaction is never exposed.
  const giftLinked = isGiftLinked(inv);
  const wishlist = giftLinked ? null : await getInviteWishlistState(inv);
  return {
    ...ownerShape(inv, responses, wishlist, now),
    responses,
    kind: inv.kind ?? 'standalone',
    gift_instance_id: undefined,
    gift: giftLinked ? await giftPresentation(inv.gift_instance_id) : null,
  };
}

export async function createInvite(customerId, body) {
  const row = sanitizeInvite(body);
  const { data, error } = await supabaseAdmin.from('lg_invitations').insert({ ...row, customer_id: customerId, token: newToken(), status: 'active' }).select(INVITE_FIELDS).single();
  if (error) {
    if (isMissingSchema(error)) throw unavailable();
    throw error;
  }
  return getMyInvite(customerId, data.id);
}

/** Edit: same link (token never changes). A cancelled invitation can no longer be edited. */
export async function updateInvite(customerId, id, body) {
  const current = await loadOwn(customerId, id);
  if (current.status === 'cancelled') throw serviceError(409, 'invite_cancelled', 'This invitation was cancelled');
  const row = sanitizeInvite({ ...current, ...(body ?? {}) });
  const { error } = await supabaseAdmin.from('lg_invitations').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id).eq('customer_id', customerId);
  if (error) throw error;
  return getMyInvite(customerId, id);
}

/** Cancel: visible to everyone with the link; every response closes; the invitation's Wishlist access is revoked. Idempotent. */
export async function cancelInvite(customerId, id) {
  const current = await loadOwn(customerId, id);
  if (current.status !== 'cancelled') {
    const at = new Date().toISOString();
    const { error } = await supabaseAdmin.from('lg_invitations').update({ status: 'cancelled', cancelled_at: at, updated_at: at }).eq('id', id).eq('customer_id', customerId);
    if (error) throw error;
  }
  await revokeInviteWishlistLinks(id);
  return getMyInvite(customerId, id);
}

function sanitizeResponse(body, allowGuests, { partial = false } = {}) {
  const b = body ?? {};
  const out = {};
  if (!partial || b.name !== undefined) {
    const name = oneLine(b.name, 60);
    if (!name) throw serviceError(400, 'name_required', 'Your name is required');
    out.name = name;
  }
  if (!partial || b.status !== undefined) {
    if (!RSVP_STATUSES.includes(b.status)) throw serviceError(400, 'invalid_status', 'Choose Yes, Maybe or No');
    out.status = b.status;
  }
  if (!partial || b.note !== undefined) out.note = str(b.note, 250);
  if (!partial || b.guests !== undefined || b.status !== undefined) {
    const n = Math.round(Number(b.guests ?? 1));
    out.guests = allowGuests && (out.status ?? b.status) === 'yes' && Number.isFinite(n) ? Math.min(MAX_GUESTS, Math.max(1, n)) : 1;
  }
  return out;
}

/** Organiser correction of one response (name / status / people / note). */
export async function correctResponse(customerId, id, responseId, body) {
  const inv = await loadOwn(customerId, id);
  if (typeof responseId !== 'string' || !ID_RE.test(responseId)) throw serviceError(404, 'not_found', 'Response not found');
  const { data: found, error: readError } = await supabaseAdmin.from('lg_invitation_responses').select(RESPONSE_FIELDS).eq('id', responseId).eq('invitation_id', inv.id).maybeSingle();
  if (readError) throw readError;
  if (!found) throw serviceError(404, 'not_found', 'Response not found');
  const patch = sanitizeResponse({ ...found, ...(body ?? {}) }, inv.rsvp_allow_guests);
  const { error } = await supabaseAdmin.from('lg_invitation_responses').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', responseId).eq('invitation_id', inv.id);
  if (error) throw error;
  return getMyInvite(customerId, id);
}

export async function deleteResponse(customerId, id, responseId) {
  const inv = await loadOwn(customerId, id);
  if (typeof responseId !== 'string' || !ID_RE.test(responseId)) throw serviceError(404, 'not_found', 'Response not found');
  const { data: found, error: readError } = await supabaseAdmin.from('lg_invitation_responses').select('id').eq('id', responseId).eq('invitation_id', inv.id).maybeSingle();
  if (readError) throw readError;
  if (!found) throw serviceError(404, 'not_found', 'Response not found');
  const { error } = await supabaseAdmin.from('lg_invitation_responses').delete().eq('id', responseId).eq('invitation_id', inv.id);
  if (error) throw error;
  return getMyInvite(customerId, id);
}

// ─── Public (guest) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function loadByToken(token) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw serviceError(404, 'invite_not_found', 'This invitation was not found');
  const { data, error } = await selectInvites((f) => supabaseAdmin.from('lg_invitations').select(f).eq('token', token).maybeSingle());
  if (error) {
    if (isMissingSchema(error)) throw serviceError(404, 'invite_not_found', 'This invitation was not found');
    throw error;
  }
  if (!data) throw serviceError(404, 'invite_not_found', 'This invitation was not found');
  return data;
}

/** Only what the card, the details, the calendar, the route and the RSVP form need. Nothing about the organiser's account. */
export async function getPublicInvite(token, now = new Date()) {
  const inv = await loadByToken(token);
  return publicView(inv, now);
}

// ─── V9: the Gift of a Gift-linked invitation, code-free ─────────────────────────────────────────────────────────────────────────

// The Gift is shown while it is (or was) live; a refunded / cancelled Gift is never presented (it can no longer be used).
const PRESENTABLE = ['scheduled', 'delivered', 'partially_redeemed', 'redeemed', 'expired', 'delivery_failed'];

/**
 * What anyone with the invitation link may see of its Gift: the type, the title, the business and (Value Gifts) the amount. The secure Gift
 * link, QR code, Gift code, public Gift id, redemption token, balance, owner, emails and claim / redeem actions are deliberately not
 * selected, so they cannot leak through an invitation (brief sections 6 and 12). `available: false` for a refunded / cancelled Gift.
 */
export async function giftPresentation(giftInstanceId) {
  if (typeof giftInstanceId !== 'string' || !ID_RE.test(giftInstanceId)) return null;
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('status, type, value_cents, gift:gifts(title_nl, title_en), location:locations(name, city:cities(name))')
    .eq('id', giftInstanceId)
    .maybeSingle();
  if (error || !data) return null;
  if (!PRESENTABLE.includes(data.status)) return { available: false };
  return {
    available: true,
    type: data.type,
    title_nl: data.gift?.title_nl ?? null,
    title_en: data.gift?.title_en ?? null,
    value_cents: data.type === 'value' ? (data.value_cents ?? null) : null,
    business_name: data.location?.name ?? null,
    city: data.location?.city?.name ?? null,
  };
}

/** The public invitation payload for an already-loaded row (the guest page, and the Gift Reveal of a Gift-linked invitation). */
export async function publicView(inv, now = new Date()) {
  const cancelled = inv.status === 'cancelled';
  const giftLinked = isGiftLinked(inv);
  const wishlist = cancelled || giftLinked ? null : await getInviteWishlistState(inv, { publicView: true });
  const win = rsvpWindow(inv, now);
  return {
    title: inv.title,
    locale: inv.locale,
    format_key: inv.format_key,
    front: inv.front,
    message: inv.message,
    sender_name: inv.sender_name,
    event_date: inv.event_date,
    start_time: inv.start_time,
    end_time: inv.end_time,
    address: inv.address,
    lat: inv.lat,
    lng: inv.lng,
    place_name: inv.place_name,
    location_note: inv.location_note,
    emoji: inv.emoji,
    lifecycle: lifecycle(inv, now),
    updated_at: inv.updated_at,
    rsvp: inv.rsvp_enabled
      ? { enabled: true, deadline: inv.rsvp_deadline, allow_guests: inv.rsvp_allow_guests, open_new: win.new, open_edit: win.edit, closed_reason: win.reason, retention: rsvpRetention(inv) }
      : { enabled: false },
    wishlist: wishlist?.active ? { token: wishlist.token } : null,
    kind: giftLinked ? 'gift' : 'standalone',
    gift: giftLinked && !cancelled ? await giftPresentation(inv.gift_instance_id) : null,
  };
}

const publicResponse = (r) => ({ name: r.name, status: r.status, guests: r.guests, note: r.note, updated_at: r.updated_at });

async function responseByEditToken(inv, editToken) {
  if (typeof editToken !== 'string' || !TOKEN_RE.test(editToken)) throw serviceError(404, 'response_not_found', 'Response not found');
  const { data, error } = await supabaseAdmin.from('lg_invitation_responses').select(RESPONSE_FIELDS).eq('edit_token_hash', hashToken(editToken)).eq('invitation_id', inv.id).maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError(404, 'response_not_found', 'Response not found');
  return data;
}

/** The guest's own response (edit link / stored on their device). Another invitation's token or a wrong token = 404. */
export async function getOwnResponse(token, editToken) {
  const inv = await loadByToken(token);
  if (!inv.rsvp_enabled) throw serviceError(404, 'response_not_found', 'Response not found');
  return { response: publicResponse(await responseByEditToken(inv, editToken)) };
}

/** A new response. Returns the personal edit token ONCE (the device stores it and shows the edit link). */
export async function submitResponse(token, body, now = new Date()) {
  const inv = await loadByToken(token);
  const win = rsvpWindow(inv, now);
  if (!inv.rsvp_enabled) throw serviceError(404, 'rsvp_disabled', 'Responses are not requested for this invitation');
  if (!win.new) throw serviceError(409, 'responses_closed', 'Responses are now closed', { reason: win.reason });
  const row = sanitizeResponse(body, inv.rsvp_allow_guests);
  const editToken = newToken();
  const { data, error } = await supabaseAdmin
    .from('lg_invitation_responses')
    .insert({ ...row, invitation_id: inv.id, edit_token_hash: hashToken(editToken) })
    .select(RESPONSE_FIELDS)
    .single();
  if (error) throw error;
  return { response: publicResponse(data), edit_token: editToken };
}

/** Edit through the personal token: updates the same row (never a duplicate). Allowed after the deadline, never after cancellation. */
export async function updateOwnResponse(token, editToken, body, now = new Date()) {
  const inv = await loadByToken(token);
  if (!inv.rsvp_enabled) throw serviceError(404, 'response_not_found', 'Response not found');
  const win = rsvpWindow(inv, now);
  const existing = await responseByEditToken(inv, editToken);
  if (!win.edit) throw serviceError(409, 'responses_closed', 'Responses are now closed', { reason: win.reason });
  const patch = sanitizeResponse({ ...existing, ...(body ?? {}) }, inv.rsvp_allow_guests);
  const { data, error } = await supabaseAdmin
    .from('lg_invitation_responses')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', existing.id)
    .eq('invitation_id', inv.id)
    .select(RESPONSE_FIELDS)
    .single();
  if (error) throw error;
  return { response: publicResponse(data) };
}

/** Card photo upload target path segment for a customer (location-images bucket, "invites/<customer>/..."). */
export const photoFolder = (customerId) => `invites/${customerId}`;
