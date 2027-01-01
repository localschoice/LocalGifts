/**
 * services/lg.selected.businesses.service.js
 *
 * Selected · Haarlem 30 · adding, editing and replacing businesses in Admin (client, 1 Jan 2027, migration 283). The client's 30
 * records stay in lib/selected/haarlem30.nl.json; lg_selected_businesses holds the Admin's changes. refreshSelectedRegistry() merges
 * them into the live list every Selected reader uses (lib/selected/render.js SELECTED_RECORDS / bySlug); the routes call it through
 * selectedRegistryMiddleware, at most once per 15 seconds per server (and right after a save on the server that saved).
 *
 * A new business starts as a copy of an existing one ("based on"): its two ideas, photos and texts, with the other business's name
 * replaced by the new name. The texts are then checked and adjusted in Mailbeheer; the named envelope for the email is drawn
 * automatically (lib/selected/envelopeArt.js). Renaming a business stops links already sent with the old name (they show the
 * "no longer available" page); a new invitation is needed. Managers only.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { STATIC_RECORDS, SELECTED_RECORDS, bySlug, applyRegistry } from '../lib/selected/render.js';
import { missingLetters } from '../lib/selected/envelopeArt.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';

const REFRESH_MS = 15_000;
const AUDIT_ID = '00000000-0000-4000-8000-000000000312';
export const SELECTED_CATEGORIES = ['Restaurants', 'Winkels', 'Ervaringen', 'Diensten'];
export const OFFER_MONTHS = [3, 6, 9, 12];
const staticSlugs = new Set(STATIC_RECORDS.map((z) => z.slug));

let rows = [];
let loadedAt = 0;
let ready = false;
let pending = null;

/** Loads the Admin's changes and refreshes the live list. Before migration 283 the 30 static records stay as they are. */
export async function refreshSelectedRegistry({ force = false } = {}) {
  if (!force && Date.now() - loadedAt < REFRESH_MS) return;
  if (pending) return pending;
  pending = (async () => {
    const { data, error } = await supabaseAdmin.from('lg_selected_businesses')
      .select('slug, record, status, replaced_by, version, updated_at, updated_by');
    if (error) {
      if (ready || loadedAt === 0) console.error('[selected] businesses not loaded:', error.message);
      ready = false;
    } else {
      rows = data || [];
      ready = true;
      applyRegistry(rows);
    }
    loadedAt = Date.now();
  })().finally(() => { pending = null; });
  return pending;
}

/** Express middleware for the Selected routes: the live list is at most 15 seconds old. Never blocks a request on failure. */
export async function selectedRegistryMiddleware(_req, _res, next) {
  try { await refreshSelectedRegistry(); } catch (err) { console.error('[selected] registry refresh failed:', err.message); }
  next();
}

// ─── Admin list ────────────────────────────────────────────────────────────────

const campaignsOf = () => {
  const map = new Map();
  for (const z of [...STATIC_RECORDS, ...SELECTED_RECORDS]) if (!map.has(z.campaign.key)) map.set(z.campaign.key, { key: z.campaign.key, name: z.campaign.name });
  return [...map.values()];
};
const rowFor = (slug) => rows.find((r) => r.slug === slug) || null;
const summary = (z, row) => ({
  slug: z.slug,
  candidate_id: z.candidateId,
  name: z.business.name,
  area: z.business.area,
  category: z.business.category,
  single: z.invitation.single === true,
  campaign: z.campaign.name,
  original: staticSlugs.has(z.slug),
  changed: !!row,
  version: row?.version ?? 0,
  updated_at: row?.updated_at ?? null,
  updated_by: row?.updated_by ?? null,
});

export async function listBusinesses({ access } = {}) {
  if (access && !access.all) return { ok: false, status: 403, error: 'manager_required' };
  await refreshSelectedRegistry({ force: true });
  const removed = rows.filter((r) => r.status === 'removed' && r.record?.slug === r.slug)
    .map((r) => ({ ...summary(r.record, r), replaced_by: r.replaced_by, replaced_by_name: bySlug.get(r.replaced_by)?.business.name ?? null }));
  return {
    ok: true,
    ready,
    businesses: SELECTED_RECORDS.map((z) => summary(z, rowFor(z.slug))),
    removed,
    options: {
      categories: SELECTED_CATEGORIES,
      areas: [...new Set(SELECTED_RECORDS.map((z) => z.business.area))].sort(),
      campaigns: campaignsOf(),
      offer_months: OFFER_MONTHS,
    },
  };
}

// ─── Input ─────────────────────────────────────────────────────────────────────

export class BusinessFieldError extends Error {
  constructor(field, message) { super(message); this.field = field; }
}
const control = /[\u0000-\u001f\u007f]/;
const text = (value, field, label, max) => {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw new BusinessFieldError(field, `Vul ${label} in.`);
  if (s.length > max) throw new BusinessFieldError(field, `${label[0].toUpperCase()}${label.slice(1)} is te lang (max. ${max} tekens).`);
  if (control.test(s) || /[<>]/.test(s)) throw new BusinessFieldError(field, `${label[0].toUpperCase()}${label.slice(1)} bevat ongeldige tekens.`);
  return s;
};

/** Name, area, category, jij/jullie and number, checked. `self`: the business being edited (its own number is allowed). */
export function normalizeBusinessInput(input, { self = null, freeing = null } = {}) {
  const name = text(input?.name, 'name', 'de naam', 60);
  const missing = missingLetters(name);
  if (missing.length) throw new BusinessFieldError('name', `Deze tekens kunnen niet op de envelop: ${missing.join(' ')}`);
  const area = text(input?.area, 'area', 'de wijk', 40);
  const category = String(input?.category ?? '');
  if (!SELECTED_CATEGORIES.includes(category)) throw new BusinessFieldError('category', 'Kies een categorie.');
  if (typeof input?.single !== 'boolean') throw new BusinessFieldError('single', 'Kies jij of jullie.');
  const candidateId = Number(input?.candidate_id);
  if (!Number.isSafeInteger(candidateId) || candidateId < 1 || candidateId > 999) throw new BusinessFieldError('candidate_id', 'Kies een nummer van 1 tot 999.');
  const taken = SELECTED_RECORDS.find((z) => z.candidateId === candidateId && z.slug !== self && z.slug !== freeing);
  if (taken) throw new BusinessFieldError('candidate_id', `Nummer ${candidateId} is al van ${taken.business.name}.`);
  const clash = SELECTED_RECORDS.find((z) => z.slug !== self && z.slug !== freeing && z.business.name.toLowerCase() === name.toLowerCase());
  if (clash) throw new BusinessFieldError('name', 'Deze zaak staat al in de lijst.');
  return { name, area, category, single: input.single, candidateId };
}

const slugify = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' en ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '') || 'zaak';

function newSlug(candidateId, name) {
  const base = `${String(candidateId).padStart(2, '0')}-${slugify(name)}`;
  const used = new Set([...staticSlugs, ...rows.map((r) => r.slug)]);
  let slug = base;
  for (let i = 2; used.has(slug); i += 1) slug = `${base}-${i}`;
  return slug;
}

// Replaces one name by another in every text of the invitation and the two ideas (greeting, introduction, button, stories...).
function renamed(value, from, to) {
  if (typeof value === 'string') return value.split(from).join(to);
  if (Array.isArray(value)) return value.map((v) => renamed(v, from, to));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renamed(v, from, to)]));
  return value;
}

function applyFields(record, f, { slug }) {
  const z = structuredClone(record);
  const from = z.business.name;
  const out = from === f.name ? z : { ...z, invitation: renamed(z.invitation, from, f.name), proposals: renamed(z.proposals, from, f.name) };
  out.slug = slug;
  out.candidateId = f.candidateId;
  out.business = { ...out.business, name: f.name, area: f.area, category: f.category };
  out.invitation = { ...out.invitation, key: slug, name: f.name, area: f.area, single: f.single };
  // Only the client's own Toujours artwork carries a printed name; every other business gets the blank envelope.
  if (slug !== '01-toujours' && out.invitation.hero !== 'brief.webp') out.invitation.hero = 'brief.webp';
  return out;
}

// ─── Save ──────────────────────────────────────────────────────────────────────

const actorOf = (admin) => admin?.email || admin?.sub || null;
const fieldError = (err) => (err instanceof BusinessFieldError ? { ok: false, status: 422, error: 'invalid_fields', field: err.field, message: err.message } : null);

async function store(slug, version, record, { status = 'active', replacedBy = null, months = null, admin }) {
  const { data, error } = await supabaseAdmin.rpc('lg_selected_business_save', {
    p_slug: slug, p_version: version, p_record: record, p_status: status, p_replaced_by: replacedBy, p_actor: actorOf(admin), p_months: months,
  });
  if (error) throw error;
  return data?.status ?? 'invalid';
}

async function audit(admin, operation, metadata) {
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.SELECTED_BUSINESS, entityId: AUDIT_ID, action: PLATFORM_AUDIT_ACTION.SELECTED_BUSINESS_CHANGED,
    actorId: admin?.sub, metadata: { operation, ...metadata },
  });
}

const refusal = (status) => ({
  stale: { ok: false, status: 409, error: 'business_changed' },
  exists: { ok: false, status: 409, error: 'business_changed' },
}[status] ?? { ok: false, status: 400, error: 'invalid_business' });

async function done(admin, operation, metadata) {
  await refreshSelectedRegistry({ force: true });
  await audit(admin, operation, metadata);
  return listBusinesses({ access: { all: true } });
}

/**
 * op: 'add' (fields + based_on + months), 'edit' (slug + version + fields), 'replace' (slug + version + fields + based_on + months:
 * the new business takes over the number of the one it replaces), 'remove' / 'restore' (slug + version).
 */
export async function changeBusiness({ op, slug, version, fields, basedOn, months, admin, access }) {
  if (access && !access.all) return { ok: false, status: 403, error: 'manager_required' };
  if (!actorOf(admin)) return { ok: false, status: 403, error: 'staff_required' };
  await refreshSelectedRegistry({ force: true });
  if (!ready) return { ok: false, status: 503, error: 'not_ready' };
  const v = Number.isSafeInteger(version) ? version : -1;

  if (op === 'add' || op === 'replace') {
    const old = op === 'replace' ? bySlug.get(slug) : null;
    if (op === 'replace' && !old) return { ok: false, status: 404, error: 'unknown_business' };
    if (op === 'replace' && v !== (rowFor(slug)?.version ?? 0)) return refusal('stale');
    const base = bySlug.get(basedOn || slug);
    if (!base) return { ok: false, status: 422, error: 'invalid_fields', field: 'based_on', message: 'Kies een zaak om van uit te gaan.' };
    if (!OFFER_MONTHS.includes(months)) return { ok: false, status: 422, error: 'invalid_fields', field: 'months', message: 'Kies een aanbodniveau.' };
    let f;
    try { f = normalizeBusinessInput(op === 'replace' ? { ...fields, candidate_id: old.candidateId } : fields, { freeing: old?.slug }); } catch (err) { return fieldError(err) ?? Promise.reject(err); }
    const newOne = newSlug(f.candidateId, f.name);
    const record = applyFields(base, f, { slug: newOne });
    delete record.invitation.printProof; // a print proof belongs to one business
    // The owner's name in the greeting belongs to the other business; the new one starts as "Team <name>". The other texts are
    // the copied business's and are marked, so Mailbeheer asks to check them before sending.
    record.invitation.greeting = `Team ${f.name}`;
    Object.assign(record, { participationConfirmed: false, publishApproved: false, copiedFrom: { slug: base.slug, name: base.business.name } });
    const saved = await store(newOne, 0, record, { months, admin });
    if (saved !== 'ok') return refusal(saved);
    if (op === 'replace') {
      const gone = await store(slug, v, rowFor(slug)?.record ?? old, { status: 'removed', replacedBy: newOne, admin });
      if (gone !== 'ok') return { ...refusal(gone), added: newOne };
    }
    return done(admin, op, { slug: newOne, name: f.name, based_on: base.slug, months, replaced: op === 'replace' ? slug : null });
  }

  const row = rowFor(slug);
  if (op === 'edit') {
    const cur = bySlug.get(slug);
    if (!cur) return { ok: false, status: 404, error: 'unknown_business' };
    if (v !== (row?.version ?? 0)) return refusal('stale');
    let f;
    try { f = normalizeBusinessInput(fields, { self: slug }); } catch (err) { return fieldError(err) ?? Promise.reject(err); }
    const record = applyFields(cur, f, { slug });
    const saved = await store(slug, v, record, { admin });
    if (saved !== 'ok') return refusal(saved);
    return done(admin, op, { slug, from: { name: cur.business.name, area: cur.business.area, category: cur.business.category, single: cur.invitation.single, number: cur.candidateId }, to: { ...f, number: f.candidateId } });
  }

  if (op === 'remove') {
    const cur = bySlug.get(slug);
    if (!cur) return { ok: false, status: 404, error: 'unknown_business' };
    if (v !== (row?.version ?? 0)) return refusal('stale');
    const saved = await store(slug, v, row?.record ?? cur, { status: 'removed', replacedBy: row?.replaced_by ?? null, admin });
    if (saved !== 'ok') return refusal(saved);
    return done(admin, op, { slug, name: cur.business.name });
  }

  if (op === 'restore') {
    if (!row || row.status !== 'removed') return { ok: false, status: 404, error: 'unknown_business' };
    if (v !== row.version) return refusal('stale');
    const taken = SELECTED_RECORDS.find((z) => z.candidateId === row.record.candidateId);
    if (taken) return { ok: false, status: 409, error: 'number_taken', message: `Nummer ${row.record.candidateId} is nu van ${taken.business.name}.` };
    const saved = await store(slug, v, row.record, { status: 'active', admin });
    if (saved !== 'ok') return refusal(saved);
    return done(admin, op, { slug, name: row.record.business.name });
  }

  return { ok: false, status: 400, error: 'invalid_operation' };
}

// Tests only: forget the loaded rows so the next refresh reads again.
export function resetSelectedRegistry() { rows = []; loadedAt = 0; ready = false; applyRegistry([]); }
