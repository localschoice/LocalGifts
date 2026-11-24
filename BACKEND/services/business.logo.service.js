/**
 * #3 (client 24 Nov 2026): Business logo on the Store Page, with Admin approval / override (migration 239).
 *   - the business uploads a logo -> `logo_pending_url`, status 'pending'; the live logo (if any) stays until Admin approves;
 *   - Admin approves (pending -> live), rejects (reason required; the live logo stays) or sets / replaces / removes the logo directly;
 *   - the business may withdraw its pending upload or remove its live logo (removing never needs approval).
 * Only `logo_url` is ever public, and only for a LIVE business (lg.public.service.js).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';

export const LOGO_FIELDS = 'id, partner_id, name, logo_url, logo_pending_url, logo_status, logo_review_note, logo_reviewed_at, logo_submitted_at';
const MISSING = /logo_(url|pending_url|status|review_note|reviewed_at|submitted_at)|schema cache|42703|PGRST204/i;

const fail = (status, code, message) => Object.assign(new Error(message ?? code), { status, code });
const unavailable = () => fail(503, 'logo_unavailable', 'Business logos are available once database migration 239 is applied.');
const isMissing = (error) => !!error && MISSING.test(`${error.code ?? ''} ${error.message ?? ''}`);

/** The logo state a business / Admin screen shows. */
export const toLogoState = (row) => ({
  logo_url: row?.logo_url ?? null,
  pending_url: row?.logo_pending_url ?? null,
  status: row?.logo_status ?? 'none',
  review_note: row?.logo_status === 'rejected' ? row?.logo_review_note ?? null : null,
  reviewed_at: row?.logo_reviewed_at ?? null,
  submitted_at: row?.logo_submitted_at ?? null,
});

async function readRow(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select(LOGO_FIELDS).eq('id', locationId).maybeSingle();
  if (isMissing(error)) throw unavailable();
  if (error) throw error;
  if (!data) throw fail(404, 'not_found', 'Location not found');
  return data;
}

async function write(locationId, patch) {
  const { data, error } = await supabaseAdmin.from('locations').update(patch).eq('id', locationId).select(LOGO_FIELDS).single();
  if (isMissing(error)) throw unavailable();
  if (error) throw error;
  return data;
}

const audit = (row, action, actorId, actorType, extra = {}) => logAuditEvent({
  partnerId: row.partner_id, entityType: ENTITY_TYPE.LOCATION, entityId: row.id, action, actorId, actorType, reason: extra.reason, metadata: extra.metadata,
});

export async function getLogo(locationId) {
  return toLogoState(await readRow(locationId));
}

/** Business upload: waits for Admin review; the live logo stays visible meanwhile. */
export async function submitLogo(locationId, url, { actorId, actorType = ACTOR_TYPE.BUSINESS_OWNER } = {}) {
  const before = await readRow(locationId);
  const row = await write(locationId, { logo_pending_url: url, logo_status: 'pending', logo_review_note: null, logo_submitted_at: new Date().toISOString() });
  await audit(row, AUDIT_ACTION.LOGO_SUBMITTED, actorId, actorType, { metadata: { pending_url: url, previous_pending_url: before.logo_pending_url ?? null } });
  return { state: toLogoState(row), replacedPendingUrl: before.logo_pending_url ?? null };
}

/** Business: withdraw a pending upload ('pending') or remove the live logo ('live'). */
export async function removeLogo(locationId, which, { actorId, actorType = ACTOR_TYPE.BUSINESS_OWNER } = {}) {
  const before = await readRow(locationId);
  let patch;
  if (which === 'pending') {
    if (!before.logo_pending_url) throw fail(409, 'nothing_pending', 'There is no logo waiting for review.');
    patch = { logo_pending_url: null, logo_status: before.logo_url ? 'approved' : 'none', logo_review_note: null };
  } else if (which === 'live') {
    if (!before.logo_url) throw fail(409, 'no_logo', 'There is no logo on the Store Page.');
    patch = { logo_url: null, logo_status: before.logo_pending_url ? 'pending' : 'none' };
  } else throw fail(400, 'invalid_target', "Use 'pending' or 'live'.");
  const row = await write(locationId, patch);
  await audit(row, AUDIT_ACTION.LOGO_REMOVED, actorId, actorType, { metadata: { which, removed_url: which === 'pending' ? before.logo_pending_url : before.logo_url } });
  return { state: toLogoState(row), removedUrl: which === 'pending' ? before.logo_pending_url : before.logo_url };
}

/** Admin: approve or reject the pending upload. Reject needs a reason; the live logo stays as it was. */
export async function reviewLogo(locationId, { decision, note } = {}, { adminId } = {}) {
  const before = await readRow(locationId);
  if (before.logo_status !== 'pending' || !before.logo_pending_url) throw fail(409, 'nothing_pending', 'There is no logo waiting for review.');
  const now = new Date().toISOString();
  if (decision === 'approve') {
    const row = await write(locationId, { logo_url: before.logo_pending_url, logo_pending_url: null, logo_status: 'approved', logo_review_note: null, logo_reviewed_at: now });
    await audit(row, AUDIT_ACTION.LOGO_APPROVED, adminId, ACTOR_TYPE.ADMIN, { metadata: { logo_url: row.logo_url, previous_logo_url: before.logo_url ?? null } });
    return { state: toLogoState(row), replacedLiveUrl: before.logo_url ?? null };
  }
  if (decision === 'reject') {
    const reason = String(note ?? '').trim();
    if (!reason) throw fail(400, 'note_required', 'A reason is required.');
    if (reason.length > 500) throw fail(400, 'note_too_long', 'Keep the reason under 500 characters.');
    const row = await write(locationId, { logo_pending_url: null, logo_status: 'rejected', logo_review_note: reason, logo_reviewed_at: now });
    await audit(row, AUDIT_ACTION.LOGO_REJECTED, adminId, ACTOR_TYPE.ADMIN, { reason, metadata: { rejected_url: before.logo_pending_url } });
    return { state: toLogoState(row), rejectedUrl: before.logo_pending_url };
  }
  throw fail(400, 'invalid_decision', "Use 'approve' or 'reject'.");
}

/** Admin override: set / replace the live logo directly (any pending upload is cleared), or remove it (url = null). */
export async function adminSetLogo(locationId, url, { adminId } = {}) {
  const before = await readRow(locationId);
  const patch = url
    ? { logo_url: url, logo_pending_url: null, logo_status: 'approved', logo_review_note: null, logo_reviewed_at: new Date().toISOString() }
    : { logo_url: null, logo_status: before.logo_pending_url ? 'pending' : 'none' };
  const row = await write(locationId, patch);
  await audit(row, url ? AUDIT_ACTION.LOGO_SET_BY_ADMIN : AUDIT_ACTION.LOGO_REMOVED, adminId, ACTOR_TYPE.ADMIN, { metadata: { logo_url: url ?? null, previous_logo_url: before.logo_url ?? null, cleared_pending_url: url ? before.logo_pending_url ?? null : null } });
  return { state: toLogoState(row), replacedUrls: [before.logo_url, url ? before.logo_pending_url : null].filter(Boolean) };
}

/** Admin queue: every location with a logo waiting for review, oldest first. */
export async function listPendingLogos() {
  const { data, error } = await supabaseAdmin.from('locations').select(`${LOGO_FIELDS}, city:cities(name)`).eq('logo_status', 'pending').order('logo_submitted_at', { ascending: true }).limit(200);
  if (isMissing(error)) return { available: false, items: [] };
  if (error) throw error;
  const sorted = [...(data ?? [])].sort((x, y) => String(x.logo_submitted_at ?? '').localeCompare(String(y.logo_submitted_at ?? '')));
  return { available: true, items: sorted.map((r) => ({ location_id: r.id, name: r.name, city: r.city?.name ?? null, ...toLogoState(r) })) };
}

/** Public: the approved logo of a location (null when none / migration missing). */
export async function publicLogoUrl(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select('logo_url, logo_status').eq('id', locationId).maybeSingle();
  if (error) return null;
  return data?.logo_url ?? null;
}
