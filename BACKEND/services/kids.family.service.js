/**
 * LocalGifts for Kids, phase 2: child profiles (My family, P16) and the child's own data — wishes (P08), places (P09), surprise drafts
 * (P10) and Gifts an adult assigned to the child (P04). Migration 273; switch and session rules in kids.childSession.service.js.
 *
 * Rules enforced here, server-side:
 *   - A child profile belongs to one adult (parent_user_id). Every read / write checks it; another adult's child = 403 not_your_child.
 *   - Only Kids-eligible Gifts for a child's own use can be added as wishes; only locations with such a Gift as places. A stored item
 *     that stopped being eligible is returned as { id, title|name: null, available: false } — never its content.
 *   - Cards reuse the public catalogue projection (lg.public.service.js listPublishedGifts / listPlaces), not a second shape.
 *   - Assigned Gifts are projected to a fixed allow-list (assignedGift below). No secure token, QR, code, receipt code, balance,
 *     amount, voucher link or email ever leaves this file for a child. Assigning never changes ownership, balance or redemption.
 *   - Deleting a profile is a soft delete that also blanks the personal fields, revokes sessions and removes wishes, places, drafts,
 *     intents and assignments (the Gift itself stays with the adult).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getKidsEligibleGiftIds, KIDS_USE, KIDS_AGE_BANDS } from './kids.service.js';
import { listPublishedGifts, listPlaces } from './lg.public.service.js';
import { check, UUID_RE, adultOwnsInstance, revokeSessionsForChild } from './kids.childSession.service.js';

export const CHILD_AVATAR_KEYS = ['fox', 'bear', 'rabbit', 'owl', 'cat', 'dog', 'lion', 'panda'];
export const MAX_CHILDREN = 8;
export const MAX_DRAFTS = 30;
export const MAX_WISHES = 100;
export const MAX_PLACES = 100;
export const MAX_INTERESTS = 12;
export const DRAFT_KINDS = ['surprise'];
const KEY_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const INTEREST_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // 29 Feb allowed; non-leap years use 28 Feb (client answer 7)

const PROFILE_FIELDS = 'id, parent_user_id, nickname, avatar_key, age_band, birthday_day, birthday_month, interests, created_at, updated_at, deleted_at';
const DRAFT_FIELDS = 'id, child_id, kind, gift_id, amount_cents, recipient_key, occasion_key, card_text, status, created_at, updated_at';

const nowIso = () => new Date().toISOString();
const isLimitError = (error) => error?.code === 'P0001' && /limit_reached/.test(error.message ?? '');
const isDuplicate = (error) => error?.code === '23505';

// ── profile validation ───────────────────────────────────────────────────────

/** Pure: validate a create (partial = false) or PATCH (partial = true) body. Returns { error } or { row }. */
export function validateChildProfile(input, { partial = false } = {}) {
  const v = input && typeof input === 'object' ? input : {};
  const row = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(v, k);

  if (!partial || has('nickname')) {
    // eslint-disable-next-line no-control-regex
    const nick = typeof v.nickname === 'string' ? v.nickname.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ') : '';
    if (nick.length < 1 || [...nick].length > 24) return { error: 'invalid_nickname' };
    row.nickname = nick;
  }
  if (!partial || has('avatar_key')) {
    if (!CHILD_AVATAR_KEYS.includes(v.avatar_key)) return { error: 'invalid_avatar' };
    row.avatar_key = v.avatar_key;
  }
  if (!partial || has('age_band')) {
    if (!KIDS_AGE_BANDS.includes(v.age_band)) return { error: 'invalid_age_band' };
    row.age_band = v.age_band;
  }
  if (!partial || has('birthday_day') || has('birthday_month')) {
    const norm = (x) => (x === undefined || x === null || x === '' ? null : Number(x));
    const day = norm(v.birthday_day); const month = norm(v.birthday_month);
    if ((day === null) !== (month === null)) return { error: 'invalid_birthday' };
    if (day !== null) {
      if (!Number.isInteger(month) || month < 1 || month > 12) return { error: 'invalid_birthday' };
      if (!Number.isInteger(day) || day < 1 || day > DAYS_IN_MONTH[month - 1]) return { error: 'invalid_birthday' };
    }
    row.birthday_day = day; row.birthday_month = month;
  }
  if (!partial || has('interests')) {
    const list = v.interests === undefined || v.interests === null ? [] : v.interests;
    if (!Array.isArray(list)) return { error: 'invalid_interests' };
    const clean = [...new Set(list.map((s) => (typeof s === 'string' ? s.trim().toLowerCase() : '')))];
    if (clean.length > MAX_INTERESTS || clean.some((s) => !INTEREST_RE.test(s))) return { error: 'invalid_interests' };
    row.interests = clean;
  }
  return { row };
}

/** The birthday shown this year: 29 Feb falls on 28 Feb in a non-leap year (client answer 7). Pure helper for later phases. */
export function birthdayForYear(day, month, year) {
  if (!day || !month) return null;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return { day: month === 2 && day === 29 && !leap ? 28 : day, month };
}

export function publicChild(row) {
  if (!row) return null;
  return {
    id: row.id, nickname: row.nickname, avatar_key: row.avatar_key, age_band: row.age_band,
    birthday_day: row.birthday_day ?? null, birthday_month: row.birthday_month ?? null, interests: row.interests ?? [],
    created_at: row.created_at ?? null, updated_at: row.updated_at ?? null,
  };
}

// ── ownership ────────────────────────────────────────────────────────────────

/** @returns {{ child } | { error, status }} — 404 for unknown / deleted, 403 not_your_child for another adult's child. */
export async function loadOwnedChild(parentUserId, childId) {
  if (!UUID_RE.test(childId ?? '')) return { error: 'not_found', status: 404 };
  const child = check(await supabaseAdmin.from('lg_child_profiles').select(PROFILE_FIELDS).eq('id', childId).maybeSingle());
  if (!child || child.deleted_at) return { error: 'not_found', status: 404 };
  if (child.parent_user_id !== parentUserId) return { error: 'not_your_child', status: 403 };
  return { child };
}

// ── eligibility helpers ──────────────────────────────────────────────────────

const childGiftIds = () => getKidsEligibleGiftIds({ use: KIDS_USE.CHILD });

async function eligibleLocationIds(giftIds) {
  const ids = [...giftIds];
  const out = new Set();
  for (let i = 0; i < ids.length; i += 200) {
    const rows = check(await supabaseAdmin.from('gifts').select('id, location_id').in('id', ids.slice(i, i + 200)));
    for (const r of rows ?? []) if (r.location_id) out.add(r.location_id);
  }
  return out;
}

/** Gift cards (public projection + available) in the order of `giftIds`; anything not eligible now = { id, title: null, available: false }. */
export async function giftCards(giftIds, eligible) {
  const ids = [...new Set(giftIds.filter(Boolean))];
  if (!ids.length) return [];
  const usable = ids.filter((id) => eligible.has(id));
  const byId = new Map();
  if (usable.length) {
    const { gifts } = await listPublishedGifts({ onlyGiftIds: usable, kidsGiftIds: eligible, sort: 'recommended', page: 1, limit: usable.length });
    for (const g of gifts ?? []) byId.set(g.id, g);
  }
  return ids.map((id) => (byId.has(id) ? { ...byId.get(id), available: true } : { id, title: null, available: false }));
}

/** Place cards (listPlaces projection + available) in the order of `locationIds`; not eligible now = { id, name: null, available: false }. */
export async function placeCards(locationIds, eligible) {
  const ids = [...new Set(locationIds.filter(Boolean))];
  if (!ids.length) return [];
  const byId = new Map();
  if (eligible.size) {
    const { places } = await listPlaces({ kidsGiftIds: eligible, page: 1, limit: 100000 });
    for (const p of places ?? []) byId.set(p.id, p);
  }
  return ids.map((id) => (byId.has(id) ? { ...byId.get(id), available: true } : { id, name: null, available: false }));
}

// ── assigned Gifts (child-safe projection) ───────────────────────────────────

// Read for the projection only. secure_token / gift codes / balance / amounts / emails are deliberately NOT selected.
const ASSIGNED_INSTANCE_FIELDS = `
  id, status, is_gift, buyer_profile_id, recipient_profile_id, revealed_at, expires_at, personal_message, sender_name, buyer_name,
  gift:gifts(title_nl, title_en, image_url),
  location:locations(name, images, city:cities(name))
`;
const AVAILABLE_STATUSES = ['active', 'delivered', 'delivery_failed', 'partially_redeemed'];
const HIDDEN_STATUSES = ['refunded', 'cancelled', 'scheduled', 'pending'];

const firstName = (s) => (typeof s === 'string' && s.trim() ? s.trim().split(/\s+/)[0].slice(0, 40) : null);

/** Pure: the ONLY shape a child (or the family view) receives for an assigned Gift. Returns null for a Gift a child must not see. */
export function projectAssignedGift(inst, parentUserId, { lang = 'nl' } = {}) {
  if (!inst || !adultOwnsInstance(inst, parentUserId) || HIDDEN_STATUSES.includes(inst.status)) return null;
  const expired = inst.status === 'expired' || (inst.expires_at && new Date(inst.expires_at).getTime() <= Date.now() && inst.status !== 'redeemed');
  const received = inst.is_gift === true && inst.recipient_profile_id === parentUserId;
  let status;
  if (inst.status === 'redeemed') status = 'used';
  else if (expired) status = 'expired';
  else if (AVAILABLE_STATUSES.includes(inst.status)) status = received && !inst.revealed_at ? 'unopened' : 'available';
  else return null;
  const gift = inst.gift ?? {};
  const title = (lang === 'en' ? gift.title_en || gift.title_nl : gift.title_nl || gift.title_en) ?? null;
  const images = Array.isArray(inst.location?.images) ? inst.location.images : [];
  const message = received && typeof inst.personal_message === 'string' && inst.personal_message.trim() ? inst.personal_message.slice(0, 1000) : null;
  return {
    instance_id: inst.id,
    title,
    image_url: gift.image_url || (typeof images[0] === 'string' ? images[0] : images[0]?.url ?? null) || null,
    business_name: inst.location?.name ?? null,
    city: inst.location?.city?.name ?? null,
    status,
    card_message: message,
    sender_first_name: received ? firstName(inst.sender_name || inst.buyer_name) : null,
    expires_at: inst.expires_at ?? null,
  };
}

async function assignedGiftsFor(child, { lang } = {}) {
  const rows = check(await supabaseAdmin.from('lg_child_gift_assignments').select('gift_instance_id, assigned_at').eq('child_id', child.id)) ?? [];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.gift_instance_id);
  const instances = [];
  for (let i = 0; i < ids.length; i += 200) {
    instances.push(...(check(await supabaseAdmin.from('gift_instances').select(ASSIGNED_INSTANCE_FIELDS).in('id', ids.slice(i, i + 200))) ?? []));
  }
  const byId = new Map(instances.map((r) => [r.id, r]));
  const rank = { unopened: 0, available: 1, used: 2, expired: 3 };
  return ids.map((id) => projectAssignedGift(byId.get(id), child.parent_user_id, { lang })).filter(Boolean)
    .sort((a, b) => rank[a.status] - rank[b.status]);
}

export async function getAssignedGift(child, instanceId, { lang } = {}) {
  if (!UUID_RE.test(instanceId ?? '')) return null;
  const a = check(await supabaseAdmin.from('lg_child_gift_assignments').select('gift_instance_id').eq('gift_instance_id', instanceId).eq('child_id', child.id).maybeSingle());
  if (!a) return null;
  const inst = check(await supabaseAdmin.from('gift_instances').select(ASSIGNED_INSTANCE_FIELDS).eq('id', instanceId).maybeSingle());
  return projectAssignedGift(inst, child.parent_user_id, { lang });
}

export const listAssignedGifts = assignedGiftsFor;

// ── wishes / places / drafts (shared by the child and adult routes) ──────────

async function wishRows(childId) {
  const rows = check(await supabaseAdmin.from('lg_child_wishes').select('gift_id, created_at').eq('child_id', childId)) ?? [];
  return rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
async function placeRows(childId) {
  const rows = check(await supabaseAdmin.from('lg_child_places').select('location_id, created_at').eq('child_id', childId)) ?? [];
  return rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
async function draftRows(childId) {
  const rows = check(await supabaseAdmin.from('lg_child_drafts').select(DRAFT_FIELDS).eq('child_id', childId)) ?? [];
  return rows.sort((a, b) => String(b.updated_at ?? b.created_at).localeCompare(String(a.updated_at ?? a.created_at)));
}

export async function listWishes(child, eligible = null) {
  const rows = await wishRows(child.id);
  return giftCards(rows.map((r) => r.gift_id), eligible ?? (rows.length ? await childGiftIds() : new Set()));
}

export async function listPlacesFor(child, eligible = null) {
  const rows = await placeRows(child.id);
  const giftSet = eligible ?? (rows.length ? await childGiftIds() : new Set());
  const locs = rows.length ? await eligibleLocationIds(giftSet) : new Set();
  const cards = await placeCards(rows.filter((r) => locs.has(r.location_id)).map((r) => r.location_id), giftSet);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return rows.map((r) => byId.get(r.location_id) ?? { id: r.location_id, name: null, available: false });
}

/** Surprise Gifts are for someone else, so a draft may hold a child-use OR a display-safe (Give) Gift. */
async function draftGiftSet() {
  const [child, display] = await Promise.all([childGiftIds(), getKidsEligibleGiftIds({ use: KIDS_USE.DISPLAY })]);
  return new Set([...child, ...display]);
}

function publicDraft(row, card) {
  return {
    id: row.id, kind: row.kind, gift_id: row.gift_id ?? null, amount_cents: row.amount_cents ?? null, recipient_key: row.recipient_key ?? null,
    occasion_key: row.occasion_key ?? null, card_text: row.card_text ?? null, status: row.status ?? 'draft',
    created_at: row.created_at ?? null, updated_at: row.updated_at ?? null, gift: card ?? null,
  };
}

export async function listDrafts(child) {
  const rows = await draftRows(child.id);
  if (!rows.length) return [];
  const set = await draftGiftSet();
  const cards = await giftCards(rows.map((r) => r.gift_id), set);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return rows.map((r) => publicDraft(r, r.gift_id ? byId.get(r.gift_id) : null));
}

async function oneDraft(child, draftId) {
  if (!UUID_RE.test(draftId ?? '')) return null;
  return check(await supabaseAdmin.from('lg_child_drafts').select(DRAFT_FIELDS).eq('id', draftId).eq('child_id', child.id).maybeSingle());
}

async function draftResponse(child, row) {
  const set = await draftGiftSet();
  const [card] = row.gift_id ? await giftCards([row.gift_id], set) : [null];
  return publicDraft(row, card);
}

/** Pure: validate a draft create (partial = false) or PATCH body. Status is server-owned (set when an adult takes over). */
export function validateDraft(input, { partial = false } = {}) {
  const v = input && typeof input === 'object' ? input : {};
  const has = (k) => Object.prototype.hasOwnProperty.call(v, k);
  const row = {};
  if (!partial) {
    if (!DRAFT_KINDS.includes(v.kind)) return { error: 'invalid_kind' };
    row.kind = v.kind;
  } else if (has('kind') && !DRAFT_KINDS.includes(v.kind)) return { error: 'invalid_kind' };
  if (!partial || has('gift_id')) {
    if (!UUID_RE.test(v.gift_id ?? '')) return { error: 'invalid_gift' };
    row.gift_id = v.gift_id;
  }
  if (!partial || has('amount_cents')) {
    const a = v.amount_cents === undefined || v.amount_cents === null || v.amount_cents === '' ? null : Number(v.amount_cents);
    if (a !== null && (!Number.isInteger(a) || a < 100 || a > 100000)) return { error: 'invalid_amount' };
    row.amount_cents = a;
  }
  for (const [field, code] of [['recipient_key', 'invalid_recipient'], ['occasion_key', 'invalid_occasion']]) {
    if (!partial || has(field)) {
      const s = v[field] === undefined || v[field] === null || v[field] === '' ? null : String(v[field]).trim().toLowerCase();
      if (s !== null && !KEY_RE.test(s)) return { error: code };
      row[field] = s;
    }
  }
  if (!partial || has('card_text')) {
    const t = v.card_text === undefined || v.card_text === null ? null : v.card_text;
    if (t !== null && (typeof t !== 'string' || [...t].length > 300)) return { error: 'invalid_card_text' };
    row.card_text = t && t.trim() ? t : null;
  }
  return { row };
}

// ── child actions ────────────────────────────────────────────────────────────

export async function addWish(child, giftId) {
  if (!UUID_RE.test(giftId ?? '')) return { error: 'invalid_gift', status: 400 };
  const existing = check(await supabaseAdmin.from('lg_child_wishes').select('gift_id').eq('child_id', child.id).eq('gift_id', giftId).maybeSingle());
  if (existing) return { data: { ok: true } };
  if (!(await childGiftIds()).has(giftId)) return { error: 'invalid_gift', status: 400 };
  if ((await wishRows(child.id)).length >= MAX_WISHES) return { error: 'limit_reached', status: 409 };
  const { error } = await supabaseAdmin.from('lg_child_wishes').insert({ child_id: child.id, gift_id: giftId });
  if (error && !isDuplicate(error)) check({ error });
  return { data: { ok: true } };
}

export async function removeWish(child, giftId) {
  if (!UUID_RE.test(giftId ?? '')) return { error: 'invalid_gift', status: 400 };
  check(await supabaseAdmin.from('lg_child_wishes').delete().eq('child_id', child.id).eq('gift_id', giftId));
  return { data: { ok: true } };
}

export async function addPlace(child, locationId) {
  if (!UUID_RE.test(locationId ?? '')) return { error: 'invalid_location', status: 400 };
  const existing = check(await supabaseAdmin.from('lg_child_places').select('location_id').eq('child_id', child.id).eq('location_id', locationId).maybeSingle());
  if (existing) return { data: { ok: true } };
  if (!(await eligibleLocationIds(await childGiftIds())).has(locationId)) return { error: 'invalid_location', status: 400 };
  if ((await placeRows(child.id)).length >= MAX_PLACES) return { error: 'limit_reached', status: 409 };
  const { error } = await supabaseAdmin.from('lg_child_places').insert({ child_id: child.id, location_id: locationId });
  if (error && !isDuplicate(error)) check({ error });
  return { data: { ok: true } };
}

export async function removePlace(child, locationId) {
  if (!UUID_RE.test(locationId ?? '')) return { error: 'invalid_location', status: 400 };
  check(await supabaseAdmin.from('lg_child_places').delete().eq('child_id', child.id).eq('location_id', locationId));
  return { data: { ok: true } };
}

export async function createDraft(child, body) {
  const { error: invalid, row } = validateDraft(body);
  if (invalid) return { error: invalid, status: 400 };
  if (!(await draftGiftSet()).has(row.gift_id)) return { error: 'invalid_gift', status: 400 };
  if ((await draftRows(child.id)).length >= MAX_DRAFTS) return { error: 'limit_reached', status: 409 };
  const { data, error } = await supabaseAdmin.from('lg_child_drafts').insert({ child_id: child.id, ...row, status: 'draft' }).select(DRAFT_FIELDS).single();
  if (isLimitError(error)) return { error: 'limit_reached', status: 409 };
  const saved = check({ data, error });
  return { data: { draft: await draftResponse(child, saved) }, status: 201 };
}

export async function updateDraft(child, draftId, body) {
  const existing = await oneDraft(child, draftId);
  if (!existing) return { error: 'not_found', status: 404 };
  const { error: invalid, row } = validateDraft(body, { partial: true });
  if (invalid) return { error: invalid, status: 400 };
  if (row.gift_id && row.gift_id !== existing.gift_id && !(await draftGiftSet()).has(row.gift_id)) return { error: 'invalid_gift', status: 400 };
  // Editing a draft an adult already took over makes it a plain draft again.
  const patch = { ...row, status: 'draft', updated_at: nowIso() };
  const rows = check(await supabaseAdmin.from('lg_child_drafts').update(patch).eq('id', existing.id).eq('child_id', child.id).select(DRAFT_FIELDS));
  return { data: { draft: await draftResponse(child, rows?.[0] ?? { ...existing, ...patch }) } };
}

export async function deleteDraft(child, draftId) {
  if (!UUID_RE.test(draftId ?? '')) return { error: 'not_found', status: 404 };
  check(await supabaseAdmin.from('lg_child_drafts').delete().eq('id', draftId).eq('child_id', child.id));
  return { data: { ok: true } };
}

// ── adult: profiles ──────────────────────────────────────────────────────────

async function activeChildren(parentUserId) {
  const rows = check(await supabaseAdmin.from('lg_child_profiles').select(PROFILE_FIELDS).eq('parent_user_id', parentUserId).is('deleted_at', null)) ?? [];
  return rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

async function countFor(table, childIds) {
  const out = new Map(childIds.map((id) => [id, 0]));
  if (!childIds.length) return out;
  const rows = check(await supabaseAdmin.from(table).select('child_id').in('child_id', childIds)) ?? [];
  for (const r of rows) out.set(r.child_id, (out.get(r.child_id) ?? 0) + 1);
  return out;
}

export async function listChildren(parentUserId) {
  const children = await activeChildren(parentUserId);
  const ids = children.map((c) => c.id);
  const [wishes, places, drafts] = await Promise.all([countFor('lg_child_wishes', ids), countFor('lg_child_places', ids), countFor('lg_child_drafts', ids)]);
  const gifts = new Map();
  for (const c of children) gifts.set(c.id, (await assignedGiftsFor(c)).length);
  return children.map((c) => ({
    ...publicChild(c),
    counts: { wishes: wishes.get(c.id) ?? 0, places: places.get(c.id) ?? 0, drafts: drafts.get(c.id) ?? 0, gifts: gifts.get(c.id) ?? 0 },
  }));
}

export async function createChild(parentUserId, body) {
  const { error: invalid, row } = validateChildProfile(body);
  if (invalid) return { error: invalid, status: 400 };
  if ((await activeChildren(parentUserId)).length >= MAX_CHILDREN) return { error: 'limit_reached', status: 409 };
  const { data, error } = await supabaseAdmin.from('lg_child_profiles').insert({ parent_user_id: parentUserId, ...row }).select(PROFILE_FIELDS).single();
  if (isLimitError(error)) return { error: 'limit_reached', status: 409 };
  return { data: { child: publicChild(check({ data, error })) }, status: 201 };
}

export async function getChildDetail(parentUserId, childId, { lang } = {}) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  const { child } = owned;
  const eligible = await childGiftIds();
  const [wishes, places, drafts, gifts] = await Promise.all([
    listWishes(child, eligible), listPlacesFor(child, eligible), listDrafts(child), assignedGiftsFor(child, { lang }),
  ]);
  return { data: { child: publicChild(child), wishes, places, drafts, gifts } };
}

export async function updateChild(parentUserId, childId, body) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  const { error: invalid, row } = validateChildProfile(body, { partial: true });
  if (invalid) return { error: invalid, status: 400 };
  if (!Object.keys(row).length) return { data: { child: publicChild(owned.child) } };
  const rows = check(await supabaseAdmin.from('lg_child_profiles').update({ ...row, updated_at: nowIso() }).eq('id', childId).eq('parent_user_id', parentUserId).select(PROFILE_FIELDS));
  return { data: { child: publicChild(rows?.[0] ?? { ...owned.child, ...row }) } };
}

export async function deleteChild(parentUserId, childId) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  await revokeSessionsForChild(childId);
  const sessions = check(await supabaseAdmin.from('lg_child_sessions').select('id').eq('child_id', childId)) ?? [];
  if (sessions.length) check(await supabaseAdmin.from('lg_child_intents').delete().in('child_session_id', sessions.map((s) => s.id)));
  for (const table of ['lg_child_wishes', 'lg_child_places', 'lg_child_drafts', 'lg_child_gift_assignments']) {
    check(await supabaseAdmin.from(table).delete().eq('child_id', childId));
  }
  // Soft delete keeps the row for the session / audit link; the personal fields are blanked.
  check(await supabaseAdmin.from('lg_child_profiles').update({
    deleted_at: nowIso(), nickname: '-', birthday_day: null, birthday_month: null, interests: [], updated_at: nowIso(),
  }).eq('id', childId).eq('parent_user_id', parentUserId));
  return { data: { ok: true } };
}

// ── adult: assignments and management ────────────────────────────────────────

export async function assignGift(parentUserId, childId, instanceId) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  if (!UUID_RE.test(instanceId ?? '')) return { error: 'invalid_instance', status: 400 };
  const inst = check(await supabaseAdmin.from('gift_instances').select('id, is_gift, buyer_profile_id, recipient_profile_id').eq('id', instanceId).maybeSingle());
  if (!adultOwnsInstance(inst, parentUserId)) return { error: 'not_found', status: 404 };
  const existing = check(await supabaseAdmin.from('lg_child_gift_assignments').select('gift_instance_id, child_id').eq('gift_instance_id', instanceId).maybeSingle());
  if (existing?.child_id === childId) return { data: { ok: true } };
  // Reassignment is explicit: unassign from the other child first, never a silent move or a double claim.
  if (existing) return { error: 'already_assigned', status: 409 };
  const { error } = await supabaseAdmin.from('lg_child_gift_assignments').insert({ gift_instance_id: instanceId, child_id: childId, parent_user_id: parentUserId });
  if (isDuplicate(error)) return { error: 'already_assigned', status: 409 };
  check({ error });
  return { data: { ok: true } };
}

export async function unassignGift(parentUserId, childId, instanceId) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  if (!UUID_RE.test(instanceId ?? '')) return { error: 'invalid_instance', status: 400 };
  check(await supabaseAdmin.from('lg_child_gift_assignments').delete().eq('gift_instance_id', instanceId).eq('child_id', childId).eq('parent_user_id', parentUserId));
  return { data: { ok: true } };
}

export async function adultRemoveWish(parentUserId, childId, giftId) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  return removeWish(owned.child, giftId);
}

export async function adultDeleteDraft(parentUserId, childId, draftId) {
  const owned = await loadOwnedChild(parentUserId, childId);
  if (owned.error) return owned;
  return deleteDraft(owned.child, draftId);
}
