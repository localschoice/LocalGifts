/**
 * Restaurant Home Delivery for Offer / Verrassing Gifts (Home Delivery ONE MASTER, 16 Nov 2026; migration 227).
 *
 * A small workflow attached to the existing paid Gift. It never creates a Gift type, payment, balance or redemption:
 *   - business settings (lg_delivery_settings): switch, PC4 areas, delivery days, windows, minimum notice. OFF stops NEW sales only;
 *   - per-Gift switch + allergens on `gifts` (reviewed Gift fields);
 *   - checkout: the giver enters the recipient's PC4; checked when the intent is made and again right before the Mollie payment;
 *   - issue: the delivery promise is frozen per Gift (lg_delivery_entitlements) so later setting / menu changes never alter it;
 *   - recipient: one request at a time via the original Gift link; only while the restaurant is open with >= 15 minutes left;
 *   - restaurant: accept or cancel before expires_at (created_at + 15 min). A late answer loses to the expiry (atomic, server clock);
 *   - handover: the existing business-account QR / code redemption. A confirmed request becomes "completed" once the Gift is redeemed.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { DAY_KEYS, DEFAULT_TIMEZONE, currentPeriod, getLocalNow, isOvernight, resolveDayHours } from '../lib/openingHours.js';

export const RESPONSE_MINUTES = 15;
export const BOOKING_HORIZON_DAYS = 21;
export const DELIVERY_STATUS = Object.freeze({
  REQUESTED: 'requested', CONFIRMED: 'confirmed', PREPARING: 'preparing', ON_THE_WAY: 'on_the_way', DELIVERED: 'delivered',
  DECLINED: 'declined', EXPIRED: 'expired', CANCELLED: 'cancelled', DELIVERY_ISSUE: 'delivery_issue', COMPLETED: 'completed',
});
/** An order attempt that still blocks a new one (A4 · 02). */
export const ACTIVE = ['requested', 'confirmed', 'preparing', 'on_the_way'];

const missingTable = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /lg_delivery_|delivery_pc4|delivery_enabled/.test(error.message ?? ''));
const err = (status, code, message) => Object.assign(new Error(message ?? code), { status, code });

// ─── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** "1017", " 1017 " -> "1017"; anything else -> null. Dutch PC4 never starts with 0. */
export function normalizePc4(value) {
  const s = String(value ?? '').trim();
  return /^[1-9][0-9]{3}$/.test(s) ? s : null;
}

/** "1017cj", "1017 CJ" -> "1017 CJ"; anything else -> null. */
export function normalizePostcode(value) {
  const m = String(value ?? '').trim().toUpperCase().match(/^([1-9][0-9]{3})\s?([A-Z]{2})$/);
  return m && !['SA', 'SD', 'SS'].includes(m[2]) ? `${m[1]} ${m[2]}` : null;
}

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** Validates + cleans a business settings payload. Returns { value } or { error }. */
export function normalizeSettings(body) {
  const enabled = body?.enabled === true;
  const areas = [...new Set((Array.isArray(body?.pc4_areas) ? body.pc4_areas : String(body?.pc4_areas ?? '').split(/[\s,;]+/))
    .map((x) => String(x).trim()).filter(Boolean))];
  const badArea = areas.find((a) => !normalizePc4(a));
  if (badArea) return { error: 'invalid_pc4_area', detail: badArea };
  if (areas.length > 200) return { error: 'too_many_areas' };
  const days = [...new Set(Array.isArray(body?.delivery_days) ? body.delivery_days : [])];
  if (days.some((d) => !DAY_KEYS.includes(d))) return { error: 'invalid_day' };
  const windows = Array.isArray(body?.delivery_windows) ? body.delivery_windows : [];
  if (windows.length > 8) return { error: 'too_many_windows' };
  for (const w of windows) {
    if (!HHMM.test(w?.start ?? '') || !HHMM.test(w?.end ?? '') || w.end <= w.start) return { error: 'invalid_window' };
  }
  const notice = Number(body?.min_notice_hours ?? 24);
  if (!Number.isInteger(notice) || notice < 0 || notice > 336) return { error: 'invalid_notice' };
  if (enabled && (!areas.length || !days.length || !windows.length)) return { error: 'incomplete_settings' };
  return {
    value: {
      enabled,
      pc4_areas: areas.sort(),
      delivery_days: DAY_KEYS.filter((d) => days.includes(d)),
      delivery_windows: [...windows].map((w) => ({ start: w.start, end: w.end })).sort((a, b) => a.start.localeCompare(b.start)),
      min_notice_hours: notice,
    },
  };
}

/** Is this Gift on sale WITH delivery right now (new purchases)? Both switches on, Offer only, at least one area. */
export function isDeliveryOnSale(gift, settings) {
  return !!gift && gift.type === 'offer' && gift.delivery_enabled === true && !!settings?.enabled && (settings.pc4_areas ?? []).length > 0;
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekdayKey = (dateStr) => DAY_KEYS[(new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7];

/**
 * Staffed request intake: open only inside the restaurant's own opening hours with >= 15 minutes of that period left.
 * @returns {{ open: boolean, closes_at?: string, reopens?: { date: string, time: string } | null }}
 */
export function requestIntake(location, now = new Date()) {
  const { date, time } = getLocalNow(location?.timezone, now);
  const period = currentPeriod(location, date, time);
  const nowMin = toMinutes(time);
  if (period) {
    let closeMin = toMinutes(period.close);
    if (isOvernight(period) && time >= period.open) closeMin += 1440;
    if (period.close === '24:00') closeMin = 1440;
    if (closeMin - nowMin >= RESPONSE_MINUTES) return { open: true, closes_at: period.close };
  }
  // Next opening that still leaves 15 minutes (today later, or the next days).
  for (let offset = 0; offset <= 14; offset += 1) {
    const d = addDays(date, offset);
    const next = resolveDayHours(location, d).periods.find((p) => offset > 0 || p.open > time);
    if (next) return { open: false, reopens: { date: d, time: next.open } };
  }
  return { open: false, reopens: null };
}

/**
 * The delivery moments a recipient may request: snapshot days + windows within the horizon, and starting at least `min_notice_hours`
 * from now (Amsterdam wall clock).
 * @returns {{ date: string, windows: {start,end}[] }[]}
 */
export function availableMoments(snapshot, now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const notice = Number(snapshot?.min_notice_hours ?? 24);
  const earliest = getLocalNow(timeZone, new Date(now.getTime() + notice * 3600 * 1000));
  const today = getLocalNow(timeZone, now).date;
  const days = snapshot?.delivery_days ?? [];
  const windows = snapshot?.delivery_windows ?? [];
  const out = [];
  for (let i = 0; i <= BOOKING_HORIZON_DAYS; i += 1) {
    const d = addDays(today, i);
    if (!days.includes(weekdayKey(d))) continue;
    const ok = windows.filter((w) => `${d} ${w.start}` >= `${earliest.date} ${earliest.time}`);
    if (ok.length) out.push({ date: d, windows: ok });
  }
  return out;
}

/** Validates the recipient's request form against the snapshot. Returns { value } or { error }. */
export function validateRequestBody(body, entitlement, now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const postcode = normalizePostcode(body?.postcode);
  if (!postcode) return { error: 'invalid_postcode' };
  if (postcode.slice(0, 4) !== entitlement.recipient_pc4) return { error: 'postcode_area_mismatch' };
  const house = String(body?.house_number ?? '').trim();
  if (!/^[1-9][0-9]{0,4}$/.test(house)) return { error: 'invalid_house_number' };
  const suffix = String(body?.house_suffix ?? '').trim().slice(0, 10) || null;
  const phone = String(body?.phone ?? '').replace(/[\s().-]/g, '');
  if (!/^\+?[0-9]{9,15}$/.test(phone)) return { error: 'invalid_phone' };
  const moments = availableMoments(entitlement.snapshot, now, timeZone);
  const day = moments.find((m) => m.date === body?.date);
  const win = day?.windows.find((w) => w.start === body?.window_start && w.end === body?.window_end);
  if (!win) return { error: 'moment_unavailable' };
  return {
    value: {
      full_postcode: postcode,
      house_number: house,
      house_suffix: suffix,
      street: String(body?.street ?? '').trim().slice(0, 120) || null,
      city: String(body?.city ?? '').trim().slice(0, 80) || null,
      preferred_date: day.date,
      window_start: win.start,
      window_end: win.end,
      phone,
    },
  };
}

/** The status a request has right now, with the hard expiry applied even when no job ran yet. */
export function effectiveStatus(request, now = new Date()) {
  if (!request) return null;
  if (request.status === DELIVERY_STATUS.REQUESTED && new Date(request.expires_at) <= now) return DELIVERY_STATUS.EXPIRED;
  return request.status;
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function getDeliverySettings(locationId) {
  const { data, error } = await supabaseAdmin.from('lg_delivery_settings').select('*').eq('location_id', locationId).maybeSingle();
  if (missingTable(error)) return null;
  if (error) throw error;
  return data ?? { location_id: locationId, enabled: false, pc4_areas: [], delivery_days: [], delivery_windows: [], min_notice_hours: 24 };
}

export async function saveDeliverySettings(locationId, body) {
  const { value, error: invalid, detail } = normalizeSettings(body);
  if (invalid) throw err(400, invalid, detail ? `${invalid}: ${detail}` : invalid);
  const { data, error } = await supabaseAdmin
    .from('lg_delivery_settings')
    .upsert({ location_id: locationId, ...value, updated_at: new Date().toISOString() }, { onConflict: 'location_id' })
    .select('*')
    .single();
  if (missingTable(error)) throw err(503, 'delivery_unavailable', 'Home delivery is not available yet.');
  if (error) throw error;
  return data;
}

// ─── Giver: PC4 check + checkout ─────────────────────────────────────────────

/**
 * What a Gift page needs to know. `areas` is never exposed (only a yes/no per PC4).
 * @returns {Promise<null | { available: boolean, delivery_days, delivery_windows, min_notice_hours }>}
 */
export async function getGiftDeliveryOffer(gift) {
  if (!gift || gift.type !== 'offer' || gift.delivery_enabled !== true) return null;
  const settings = await getDeliverySettings(gift.location_id).catch(() => null);
  if (!isDeliveryOnSale(gift, settings)) return null;
  return {
    available: true,
    delivery_days: settings.delivery_days,
    delivery_windows: settings.delivery_windows,
    min_notice_hours: settings.min_notice_hours,
  };
}

/** @returns {Promise<{ delivery: boolean, eligible?: boolean }>} */
export async function checkGiftPc4(giftId, pc4Input) {
  const { data: gift, error } = await supabaseAdmin.from('gifts').select('id, type, location_id, delivery_enabled').eq('id', giftId).maybeSingle();
  if (missingTable(error)) return { delivery: false };
  if (error) throw error;
  if (!gift) throw err(404, 'not_found');
  const settings = await getDeliverySettings(gift.location_id);
  if (!isDeliveryOnSale(gift, settings)) return { delivery: false };
  const pc4 = normalizePc4(pc4Input);
  if (!pc4) return { delivery: true, eligible: false, reason: 'invalid_pc4' };
  return { delivery: true, eligible: settings.pc4_areas.includes(pc4) };
}

/**
 * Server-side gate for a NEW purchase. Returns null when the Gift is not a delivery Gift; otherwise the clean PC4, or throws 400.
 * `gift` needs id, type, location_id; delivery_enabled is read here so the shared checkout select does not depend on migration 227.
 */
export async function assertPurchasePc4(gift, pc4Input) {
  if (!gift || gift.type !== 'offer') return null;
  const result = await checkGiftPc4(gift.id, pc4Input);
  if (!result.delivery) return null;
  if (!result.eligible) throw err(400, normalizePc4(pc4Input) ? 'delivery_pc4_outside_area' : 'delivery_pc4_required', 'This Gift can only be bought for a postcode in the delivery area.');
  return normalizePc4(pc4Input);
}

export async function saveIntentPc4(intentId, pc4) {
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update({ delivery_pc4: pc4 }).eq('id', intentId);
  if (error && !missingTable(error)) throw error;
}

export async function getIntentPc4(intentId) {
  const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('delivery_pc4').eq('id', intentId).maybeSingle();
  if (missingTable(error)) return null;
  if (error) throw error;
  return data?.delivery_pc4 ?? null;
}

/**
 * At issue (webhook): freeze the sold delivery promise on the Gift. Idempotent (primary key on the instance). Only for an intent that
 * carried a validated PC4 for a delivery Gift.
 */
export async function attachDeliveryEntitlement(instanceId, intentId, giftId) {
  const pc4 = intentId ? await getIntentPc4(intentId) : null;
  if (!pc4) return null;
  const { data: gift, error: gErr } = await supabaseAdmin
    .from('gifts')
    .select('id, type, location_id, title_nl, title_en, description_nl, description_en, inclusions, allergens_nl, allergens_en, offer_conditions_nl, offer_conditions_en, delivery_enabled')
    .eq('id', giftId)
    .maybeSingle();
  if (gErr) throw gErr;
  if (!gift || gift.type !== 'offer') return null;
  const settings = await getDeliverySettings(gift.location_id);
  const snapshot = {
    version: 1,
    title_nl: gift.title_nl, title_en: gift.title_en,
    description_nl: gift.description_nl, description_en: gift.description_en,
    inclusions: gift.inclusions ?? [],
    allergens_nl: gift.allergens_nl ?? null, allergens_en: gift.allergens_en ?? null,
    delivery_days: settings?.delivery_days ?? [],
    delivery_windows: settings?.delivery_windows ?? [],
    min_notice_hours: settings?.min_notice_hours ?? 24,
    delivery_included: true,
  };
  const { error } = await supabaseAdmin
    .from('lg_delivery_entitlements')
    .upsert({ gift_instance_id: instanceId, location_id: gift.location_id, recipient_pc4: pc4, snapshot }, { onConflict: 'gift_instance_id', ignoreDuplicates: true });
  if (error) throw error;
  return { recipient_pc4: pc4, snapshot };
}

// ─── Orders (A4): shared ─────────────────────────────────────────────────────

/**
 * A4 order transitions. Each is one conditional UPDATE on the current status (stale or concurrent writers lose), followed by one
 * event row (unique per order attempt + state, so retries never duplicate it). Delivery never redeems or refunds the Gift.
 */
export const TRANSITIONS = Object.freeze({
  accept: { from: ['requested'], to: 'confirmed', deadline: true },
  decline: { from: ['requested'], to: 'declined', deadline: true },
  start_preparing: { from: ['confirmed'], to: 'preparing' },
  on_the_way: { from: ['preparing'], to: 'on_the_way' },
  delivered: { from: ['on_the_way'], to: 'delivered' },
  issue: { from: ['preparing', 'on_the_way'], to: 'delivery_issue' },
  cancel: { from: ['confirmed', 'preparing'], to: 'cancelled' },
});

/** The actions a business may take on an order in this status (the UI shows only these; the server checks again). */
export function allowedActions(status) {
  return Object.entries(TRANSITIONS).filter(([, t]) => t.from.includes(status)).map(([k]) => k);
}

function makeReference() {
  return `LG-${String(Math.floor(Math.random() * 90000) + 10000)}`;
}

async function recordEvent(request, previousStatus, newStatus, actorType, actorId = null, note = null, at = new Date()) {
  const { data, error } = await supabaseAdmin
    .from('lg_delivery_request_events')
    .insert({ request_id: request.id, gift_instance_id: request.gift_instance_id, location_id: request.location_id, actor_type: actorType, actor_id: actorId, previous_status: previousStatus, new_status: newStatus, note, created_at: at.toISOString() })
    .select('id')
    .maybeSingle();
  if (error?.code === '23505') return null; // already recorded (retry / concurrent writer): not a new event
  if (error && !missingTable(error)) throw error;
  return data?.id ?? null;
}

/** Applies the hard 15-minute expiry in the database (atomic; a late accept can never win), recording each expiry once. */
export async function expireStaleRequests(filter = {}) {
  const nowIso = new Date().toISOString();
  let q = supabaseAdmin.from('lg_delivery_requests').update({ status: DELIVERY_STATUS.EXPIRED, status_changed_at: nowIso }).eq('status', DELIVERY_STATUS.REQUESTED).lte('expires_at', nowIso);
  if (filter.locationId) q = q.eq('location_id', filter.locationId);
  if (filter.instanceId) q = q.eq('gift_instance_id', filter.instanceId);
  let { data, error } = await q.select('id, gift_instance_id, location_id, expires_at, reference');
  if (error && /status_changed_at|reference/.test(error.message ?? '')) {
    // migration 231 not applied yet
    let q2 = supabaseAdmin.from('lg_delivery_requests').update({ status: DELIVERY_STATUS.EXPIRED }).eq('status', DELIVERY_STATUS.REQUESTED).lte('expires_at', nowIso);
    if (filter.locationId) q2 = q2.eq('location_id', filter.locationId);
    if (filter.instanceId) q2 = q2.eq('gift_instance_id', filter.instanceId);
    ({ data, error } = await q2.select('id, gift_instance_id, location_id, expires_at'));
  }
  if (error && !missingTable(error)) throw error;
  for (const r of data ?? []) {
    const eventId = await recordEvent(r, 'requested', 'expired', 'system', null, null, new Date(r.expires_at)).catch(() => null);
    if (eventId) onTransition?.({ request: r, previousStatus: 'requested', newStatus: 'expired', eventId, actor: 'system' });
  }
}

/** Notification hook (set by the notifications module, so this service stays free of email code). */
let onTransition = null;
export function setTransitionListener(fn) { onTransition = fn; }

const instanceRequestable = (inst, now = new Date()) => !!inst
  && inst.status === GIFT_INSTANCE_STATUS.DELIVERED
  && !inst.refunded_at
  && !inst.refund_lock
  && (!inst.expires_at || new Date(inst.expires_at) > now);

async function listEvents(requestIds) {
  if (!requestIds.length) return new Map();
  const { data, error } = await supabaseAdmin.from('lg_delivery_request_events').select('request_id, previous_status, new_status, actor_type, note, created_at').in('request_id', requestIds).order('created_at');
  if (error) { if (missingTable(error)) return new Map(); throw error; }
  const map = new Map();
  for (const e of data ?? []) map.set(e.request_id, [...(map.get(e.request_id) ?? []), { status: e.new_status, from: e.previous_status, actor: e.actor_type, note: e.note, at: e.created_at }]);
  return map;
}

// ─── Recipient (via the original Gift link) ──────────────────────────────────

async function loadInstanceByToken(token) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, status, type, location_id, expires_at, refunded_at, refund_lock, revealed_at, is_gift, location:locations(id, name, timezone, weekly_hours, opening_hours, contact, location_special_dates(id, date, end_date, closed, open_time, close_time, periods))')
    .eq('secure_token', token)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { location_special_dates: specialDates, ...loc } = data.location ?? {};
  return { ...data, location: { ...loc, special_dates: specialDates ?? [] } };
}

export async function getEntitlement(instanceId) {
  const { data, error } = await supabaseAdmin.from('lg_delivery_entitlements').select('*').eq('gift_instance_id', instanceId).maybeSingle();
  if (missingTable(error)) return null;
  if (error) throw error;
  return data;
}

async function latestRequest(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('lg_delivery_requests')
    .select('*')
    .eq('gift_instance_id', instanceId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

const publicRequest = (r, now = new Date(), events = []) => r && ({
  id: r.id,
  reference: r.reference ?? null,
  status: effectiveStatus(r, now),
  preferred_date: r.preferred_date,
  window_start: r.window_start,
  window_end: r.window_end,
  agreed_date: r.agreed_date,
  agreed_window_start: r.agreed_window_start,
  agreed_window_end: r.agreed_window_end,
  full_postcode: r.full_postcode,
  house_number: r.house_number,
  house_suffix: r.house_suffix,
  street: r.street,
  city: r.city,
  created_at: r.created_at,
  expires_at: r.expires_at,
  responded_at: r.responded_at,
  completed_at: r.completed_at,
  issue_note: r.issue_note ?? null,
  events,
});

/**
 * Everything the recipient's delivery panel needs. null = this Gift has no delivery promise (show nothing).
 */
export async function getDeliveryForToken(token, now = new Date()) {
  const inst = await loadInstanceByToken(token);
  if (!inst) throw err(404, 'not_found');
  const entitlement = await getEntitlement(inst.id);
  if (!entitlement) return null;
  await expireStaleRequests({ instanceId: inst.id });
  const request = await latestRequest(inst.id);
  const events = request ? (await listEvents([request.id])).get(request.id) ?? [] : [];
  const status = effectiveStatus(request, now);
  const active = ACTIVE.includes(status);
  const intake = requestIntake(inst.location, now);
  const giftOk = instanceRequestable(inst, now);
  return {
    recipient_pc4: entitlement.recipient_pc4,
    snapshot: entitlement.snapshot,
    business: { name: inst.location?.name ?? null, phone: inst.location?.contact?.phone ?? null },
    gift_state: giftOk ? 'valid' : inst.status === GIFT_INSTANCE_STATUS.REDEEMED ? 'redeemed' : 'unavailable',
    intake,
    can_request: giftOk && !active && intake.open,
    moments: giftOk && !active ? availableMoments(entitlement.snapshot, now, inst.location?.timezone ?? DEFAULT_TIMEZONE) : [],
    request: publicRequest(request, now, events),
    server_now: now.toISOString(),
  };
}

export async function createRequestForToken(token, body, now = new Date()) {
  const inst = await loadInstanceByToken(token);
  if (!inst) throw err(404, 'not_found');
  const entitlement = await getEntitlement(inst.id);
  if (!entitlement) throw err(404, 'no_delivery');
  if (!instanceRequestable(inst, now)) throw err(409, 'gift_not_requestable', 'This Gift can no longer be delivered.');
  if (!requestIntake(inst.location, now).open) throw err(409, 'intake_closed', 'Requests are possible during opening hours.');
  const { value, error: invalid } = validateRequestBody(body, entitlement, now, inst.location?.timezone ?? DEFAULT_TIMEZONE);
  if (invalid) throw err(400, invalid);

  await expireStaleRequests({ instanceId: inst.id });
  const row = {
    gift_instance_id: inst.id,
    location_id: inst.location_id,
    status: DELIVERY_STATUS.REQUESTED,
    ...value,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + RESPONSE_MINUTES * 60 * 1000).toISOString(),
  };
  let data; let error;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    ({ data, error } = await supabaseAdmin.from('lg_delivery_requests').insert({ ...row, reference: makeReference(), status_changed_at: row.created_at }).select('*').single());
    if (error && /reference|status_changed_at/.test(error.message ?? '') && error.code !== '23505') {
      ({ data, error } = await supabaseAdmin.from('lg_delivery_requests').insert(row).select('*').single()); // before migration 231
      break;
    }
    if (error?.code === '23505' && /reference/.test(error.message ?? '')) continue; // reference collision: new one
    break;
  }
  if (error?.code === '23505') throw err(409, 'request_already_active', 'A delivery request is already open for this Gift.');
  if (error) throw error;
  const eventId = await recordEvent(data, null, 'requested', 'recipient', null, null, now);
  if (eventId) onTransition?.({ request: data, previousStatus: null, newStatus: 'requested', eventId, actor: 'recipient' });
  return { request: publicRequest(data, now, [{ status: 'requested', from: null, actor: 'recipient', at: data.created_at }]), location: inst.location };
}

/**
 * Client answer 14 (19 Nov 2026): the recipient cancels their own delivery request while it still waits for the restaurant
 * ('requested'). After acceptance only the restaurant can cancel (until 'on_the_way'); the recipient is told to contact it. One
 * conditional UPDATE (a concurrent accept or the expiry wins), one event. The Gift itself is never touched: it stays valid and a new
 * request can be made right away.
 */
export async function cancelRequestForToken(token, body = {}, now = new Date()) {
  const inst = await loadInstanceByToken(token);
  if (!inst) throw err(404, 'not_found');
  await expireStaleRequests({ instanceId: inst.id });
  const current = await latestRequest(inst.id);
  if (!current) throw err(404, 'no_request');
  if (body?.request_id && body.request_id !== current.id) throw err(409, 'stale_status', 'This order has already changed.');
  const status = effectiveStatus(current, now);
  if (status !== DELIVERY_STATUS.REQUESTED) {
    if (['confirmed', 'preparing', 'on_the_way'].includes(status)) {
      throw Object.assign(err(409, 'contact_business', 'The business has already accepted this order. Please contact the business to cancel.'), { phone: inst.location?.contact?.phone ?? null });
    }
    throw err(409, 'action_not_available', 'This order can no longer be cancelled.');
  }
  const nowIso = now.toISOString();
  const { data, error } = await supabaseAdmin.from('lg_delivery_requests')
    .update({ status: DELIVERY_STATUS.CANCELLED, status_changed_at: nowIso })
    .eq('id', current.id).eq('status', DELIVERY_STATUS.REQUESTED).gt('expires_at', nowIso)
    .select('*').maybeSingle();
  if (error) throw error;
  if (!data) {
    await expireStaleRequests({ instanceId: inst.id });
    throw err(409, 'stale_status', 'This order has already changed.');
  }
  const eventId = await recordEvent(data, 'requested', 'cancelled', 'recipient', null, null, now);
  if (eventId) onTransition?.({ request: data, previousStatus: 'requested', newStatus: 'cancelled', eventId, actor: 'recipient' });
  const events = await listEvents([data.id]);
  return publicRequest(data, now, events.get(data.id) ?? []);
}

// ─── Restaurant (existing business account) ──────────────────────────────────

const businessRequest = (r, now = new Date(), events = []) => ({
  ...publicRequest(r, now, events),
  phone: r.phone,
  gift_instance_id: r.gift_instance_id,
  actions: allowedActions(effectiveStatus(r, now)),
});

const ORDER_SELECT = '*, instance:gift_instances(id, status, gift_id_public, recipient_name, gift:gifts(title_nl, title_en))';
const withGift = (r) => ({ public_id: r.instance?.gift_id_public ?? null, title_nl: r.instance?.gift?.title_nl ?? null, title_en: r.instance?.gift?.title_en ?? null, recipient_name: r.instance?.recipient_name ?? null, gift_status: r.instance?.status ?? null });

/**
 * Orders of one location. filter: 'open' (awaiting acceptance + in progress), 'history' (finished), or 'all' (open + last 60 days).
 */
export async function listRequestsForLocation(locationId, { filter = 'all' } = {}, now = new Date()) {
  await expireStaleRequests({ locationId });
  const since = new Date(now.getTime() - 60 * 24 * 3600 * 1000).toISOString();
  let q = supabaseAdmin.from('lg_delivery_requests').select(ORDER_SELECT).eq('location_id', locationId);
  if (filter === 'open') q = q.in('status', ACTIVE);
  else if (filter === 'history') q = q.not('status', 'in', `(${ACTIVE.join(',')})`).gte('created_at', since);
  else q = q.or(`status.in.(${ACTIVE.join(',')}),created_at.gte.${since}`);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(200);
  if (missingTable(error)) return [];
  if (error) throw error;
  const events = await listEvents((data ?? []).map((r) => r.id));
  return (data ?? []).map((r) => ({ ...businessRequest(r, now, events.get(r.id) ?? []), gift: withGift(r) }));
}

/** One order (the order detail screen). */
export async function getRequestForLocation(requestId, locationId, now = new Date()) {
  await expireStaleRequests({ locationId });
  const { data, error } = await supabaseAdmin.from('lg_delivery_requests').select(ORDER_SELECT).eq('id', requestId).eq('location_id', locationId).maybeSingle();
  if (missingTable(error)) return null;
  if (error) throw error;
  if (!data) return null;
  const events = await listEvents([data.id]);
  return { ...businessRequest(data, now, events.get(data.id) ?? []), gift: withGift(data) };
}

/** The delivery order(s) of one sold Gift, for the existing Sale detail. */
export async function getRequestsForInstance(instanceId, locationId, now = new Date()) {
  await expireStaleRequests({ instanceId });
  const { data, error } = await supabaseAdmin.from('lg_delivery_requests').select('*').eq('gift_instance_id', instanceId).eq('location_id', locationId).order('created_at', { ascending: false });
  if (missingTable(error)) return { entitled: false, requests: [] };
  if (error) throw error;
  const entitlement = await getEntitlement(instanceId);
  const events = await listEvents((data ?? []).map((r) => r.id));
  return { entitled: !!entitlement, recipient_pc4: entitlement?.recipient_pc4 ?? null, requests: (data ?? []).map((r) => businessRequest(r, now, events.get(r.id) ?? [])) };
}

/**
 * One business action. `expected` (the status the screen showed) makes a stale tap fail instead of acting on a newer state.
 * accept may carry a phone-agreed date/window; issue may carry a short note.
 */
export async function transitionRequest(requestId, locationId, body, actorId, now = new Date()) {
  const action = body?.action === 'cancel_request' ? 'decline' : body?.action; // 227's "cancel" of a waiting request = decline
  const legacyCancel = action === 'cancel';
  const nowIso = now.toISOString();
  const { data: current, error: rErr } = await supabaseAdmin.from('lg_delivery_requests').select('*').eq('id', requestId).eq('location_id', locationId).maybeSingle();
  if (rErr) throw rErr;
  if (!current) throw err(404, 'not_found');
  const status = effectiveStatus(current, now);
  // 227 clients sent "cancel" for a waiting request: that is a decline in A4 terms.
  const key = legacyCancel && status === 'requested' ? 'decline' : action;
  const t = TRANSITIONS[key];
  if (!t) throw err(400, 'invalid_action');
  if (body?.expected && body.expected !== status) throw err(409, 'stale_status', 'This order has already been processed.');
  if (!t.from.includes(status)) {
    if (status === 'expired') throw err(409, 'request_not_pending', 'The response deadline has passed.');
    throw err(409, 'action_not_available', 'This action is no longer available.');
  }
  const patch = { status: t.to, status_changed_at: nowIso };
  if (key === 'accept' || key === 'decline') Object.assign(patch, { responded_at: nowIso, responded_by: actorId ?? null });
  if (key === 'accept' && (body.agreed_date || body.agreed_window_start || body.agreed_window_end)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.agreed_date ?? '') || !HHMM.test(body.agreed_window_start ?? '') || !HHMM.test(body.agreed_window_end ?? '') || body.agreed_window_end <= body.agreed_window_start) throw err(400, 'invalid_agreed_time');
    Object.assign(patch, { agreed_date: body.agreed_date, agreed_window_start: body.agreed_window_start, agreed_window_end: body.agreed_window_end });
  }
  if (key === 'delivered') patch.completed_at = nowIso;
  if (key === 'issue') patch.issue_note = String(body.note ?? '').trim().slice(0, 300) || null;

  let q = supabaseAdmin.from('lg_delivery_requests').update(patch).eq('id', requestId).eq('location_id', locationId).eq('status', current.status);
  if (t.deadline) q = q.gt('expires_at', nowIso); // server_time < expires_at, else the expiry wins
  let { data, error } = await q.select('*').maybeSingle();
  if (error && /status_changed_at|issue_note/.test(error.message ?? '')) {
    // before migration 231: only the 227 states exist
    const { status_changed_at: _s, issue_note: _n, ...old } = patch;
    let q2 = supabaseAdmin.from('lg_delivery_requests').update({ ...old, status: key === 'decline' ? 'cancelled' : old.status }).eq('id', requestId).eq('location_id', locationId).eq('status', current.status);
    if (t.deadline) q2 = q2.gt('expires_at', nowIso);
    ({ data, error } = await q2.select('*').maybeSingle());
  }
  if (error) throw error;
  if (!data) {
    await expireStaleRequests({ locationId });
    throw err(409, t.deadline ? 'request_not_pending' : 'stale_status', t.deadline ? 'The response deadline has passed.' : 'This order has already been processed.');
  }
  const eventId = await recordEvent(data, current.status, data.status, 'business', actorId, patch.issue_note ?? null, now);
  if (eventId) onTransition?.({ request: data, previousStatus: current.status, newStatus: data.status, eventId, actor: 'business' });
  const events = await listEvents([data.id]);
  return businessRequest(data, now, events.get(data.id) ?? []);
}

/** 227 name kept for callers/tests: accept / cancel. */
export const respondToRequest = (requestId, locationId, body, actorId, now) => transitionRequest(requestId, locationId, body, actorId, now);

// ─── Gift Journey (A3): committed delivery events for one Gift ──────────────

/** All order attempts + their events for one Gift (A3). Address/phone only when `includePrivate` (recipient, business, admin). */
export async function getDeliveryJourney(instanceId, { includePrivate = false } = {}, now = new Date()) {
  await expireStaleRequests({ instanceId }).catch(() => {});
  const { data, error } = await supabaseAdmin.from('lg_delivery_requests').select('*').eq('gift_instance_id', instanceId).order('created_at');
  if (missingTable(error)) return [];
  if (error) throw error;
  const events = await listEvents((data ?? []).map((r) => r.id));
  return (data ?? []).map((r) => {
    const base = { id: r.id, reference: r.reference ?? null, status: effectiveStatus(r, now), created_at: r.created_at, expires_at: r.expires_at, events: events.get(r.id) ?? [] };
    return includePrivate ? { ...base, ...publicRequest(r, now, base.events) } : base;
  });
}

// ─── Address lookup (PDOK Locatieserver, free Dutch government address service) ─

export async function lookupAddress(postcodeInput, houseNumber) {
  const postcode = normalizePostcode(postcodeInput);
  if (!postcode || !/^[1-9][0-9]{0,4}$/.test(String(houseNumber ?? '').trim())) return null;
  const q = `postcode:${postcode.replace(' ', '')} and huisnummer:${String(houseNumber).trim()}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 3000);
  try {
    const res = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?fq=type:adres&rows=1&fl=straatnaam,woonplaatsnaam&q=${encodeURIComponent(q)}`, { signal: ctl.signal });
    if (!res.ok) return null;
    const doc = (await res.json())?.response?.docs?.[0];
    return doc ? { street: doc.straatnaam ?? null, city: doc.woonplaatsnaam ?? null } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLocationPartnerContact(locationId) {
  const { data } = await supabaseAdmin.from('locations').select('partner_id, name').eq('id', locationId).maybeSingle();
  return data;
}

/** Gift page: delivery details of a Gift on sale with delivery, or null. Tolerates migration 227 not being applied. */
export async function getGiftDeliveryPublic(giftId) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .select('id, type, location_id, delivery_enabled, allergens_nl, allergens_en')
    .eq('id', giftId)
    .maybeSingle();
  if (missingTable(error) || !gift) return null;
  if (error) throw error;
  const offer = await getGiftDeliveryOffer(gift);
  return offer ? { ...offer, allergens_nl: gift.allergens_nl ?? null, allergens_en: gift.allergens_en ?? null } : null;
}
