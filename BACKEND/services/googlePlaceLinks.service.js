/**
 * Google listing links (client answer 4, 30 Nov 2026, migration 253 `location_google_links`).
 *
 * Store Page: resolveStorePagePlaceId() returns the Place ID to show Google rating / reviews / hours for, or null:
 *   1. an 'auto' or 'approved' link                                   -> used
 *   2. a 'pending' (uncertain) link                                   -> nothing shown until Admin decides
 *   3. locations.google_place_id without a row (picked by the business at registration, or linked before 253): checked with the matching
 *      rule once; a clear match becomes 'auto', anything else 'pending'
 *   4. automatic search (GOOGLE_PLACES_AUTO_LINK not off): the first candidate that clearly matches becomes 'auto'; an uncertain one 'pending'
 *   Rejected / unlinked Place IDs are skipped in 3 and 4, so a rejected connection is never recreated automatically.
 * Admin: list (queue), approve / reject / unlink a link, or link a listing by hand (approved). Every Admin decision and every automatic
 * link or suggestion writes an audit_events row. Admin approval is mirrored into locations.google_place_id. Google's name / address are
 * never stored: the Admin views read them live (lib/googlePlaces.js placeSummary, memory only).
 * Until migration 253 is applied the Store Page keeps working from memory (googlePlaces.resolvePlaceForLocation) and Admin answers
 * `links_unavailable`.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { placeStorePage, placeSummary, searchPlaceCandidates, autoLinkEnabled, googlePlacesEnabled, resolvePlaceForLocation } from '../lib/googlePlaces.js';
import { scoreGoogleMatch } from '../lib/googlePlaceMatch.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';

export const LINK_FIELDS = 'id, location_id, place_id, status, source, google_name, google_address, distance_m, match_score, match_reason, decided_by, decided_at, decision_note, created_at, updated_at';
export const LIVE_STATUSES = ['auto', 'approved'];
const BLOCKED_STATUSES = ['rejected', 'unlinked'];
const STATUSES = ['auto', 'approved', 'pending', 'rejected', 'unlinked'];

export const isMissingLinksTable = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /location_google_links/.test(error.message ?? ''));
const fail = (status, code, message) => Object.assign(new Error(message ?? code), { status, code });

const num = (v) => (v == null || v === '' ? NaN : Number(v));
const oursOf = (loc) => ({
  name: loc?.name ?? null,
  address: loc?.address ?? null,
  postcode: loc?.postcode ?? null,
  lat: num(loc?.lat ?? loc?.coordinates?.lat),
  lng: num(loc?.lng ?? loc?.coordinates?.lng),
});

/** @returns {Promise<{ available: boolean, rows: object[] }>} */
export async function readLinks(locationId) {
  const { data, error } = await supabaseAdmin.from('location_google_links').select(LINK_FIELDS).eq('location_id', locationId).order('updated_at', { ascending: false });
  if (isMissingLinksTable(error)) return { available: false, rows: [] };
  if (error) throw error;
  return { available: true, rows: data ?? [] };
}

// Owner decision 30 Nov 2026: Google's name / address are never stored (Google's terms allow storing the Place ID only); the Admin views
// read them live (withGoogleDetails). The columns stay, always NULL (migration 256 clears older values).
const evidence = (match) => ({
  google_name: null,
  google_address: null,
  distance_m: match.distance_m,
  match_score: match.score,
  match_reason: match.reason,
});

const audit = (partnerId, locationId, action, { actorId = null, actorType = ACTOR_TYPE.SYSTEM, reason, metadata } = {}) => (partnerId
  ? logAuditEvent({ partnerId, entityType: ENTITY_TYPE.LOCATION, entityId: locationId, action, actorId, actorType, reason, metadata })
  : null);

/** Inserts an automatic link / suggestion. A concurrent insert of the same pair (or a second live link) is ignored. */
async function insertSystemLink(location, placeId, status, source, match) {
  const row = { location_id: location.id, place_id: placeId, status, source, ...evidence(match) };
  // 23505 = this pair already has a row, or another request just saved a live link: keep what is there
  const { data, error } = await supabaseAdmin.from('location_google_links').insert(row).select('id');
  if (error) {
    if (error.code !== '23505') console.error('[googlePlaceLinks] link not saved:', error.message);
    return false;
  }
  if ((data ?? []).length) {
    await audit(location.partner_id, location.id, status === 'auto' ? AUDIT_ACTION.GOOGLE_LINK_AUTO_LINKED : AUDIT_ACTION.GOOGLE_LINK_SUGGESTED,
      { metadata: { place_id: placeId, source, match_score: match.score, match_reason: match.reason, distance_m: match.distance_m } });
  }
  return true;
}

/**
 * The Place ID the Store Page uses for Google data, or null. Never throws (a Google or database problem = LocalGifts data only).
 * @param {{ id, partner_id?, name, address, postcode?, city?, lat?, lng?, google_place_id? }} location
 */
export async function resolveStorePagePlaceId(location, { language = 'nl' } = {}) {
  try {
    if (!location?.id || !googlePlacesEnabled()) return null;
    const ours = oursOf(location);
    const { available, rows } = await readLinks(location.id);
    if (!available) {
      // migration 253 not applied: the saved listing only when it clearly matches, else a memory-only automatic match
      if (location.google_place_id) {
        const details = await placeStorePage(location.google_place_id, { language });
        return scoreGoogleMatch(ours, details).decision === 'match' ? location.google_place_id : null;
      }
      return await resolvePlaceForLocation({ id: location.id, name: ours.name, address: ours.address, postcode: ours.postcode, city: location.city, lat: ours.lat, lng: ours.lng, language });
    }
    const live = rows.find((r) => LIVE_STATUSES.includes(r.status));
    if (live) return live.place_id;
    if (rows.some((r) => r.status === 'pending')) return null;
    const blocked = new Set(rows.filter((r) => BLOCKED_STATUSES.includes(r.status)).map((r) => r.place_id));

    // the listing saved on the location (business registration / an earlier manual link), checked once
    const saved = location.google_place_id;
    if (saved && !blocked.has(saved)) {
      const details = await placeStorePage(saved, { language });
      if (!details) return null; // Google unavailable: decide on a later view
      const match = scoreGoogleMatch(ours, details);
      const status = match.decision === 'match' ? 'auto' : 'pending';
      await insertSystemLink(location, saved, status, 'business', match);
      return status === 'auto' ? saved : null;
    }

    if (!autoLinkEnabled()) return null;
    const candidates = (await searchPlaceCandidates({ id: location.id, name: ours.name, address: ours.address, city: location.city, lat: ours.lat, lng: ours.lng, postcode: ours.postcode }))
      .filter((c) => !blocked.has(c)).slice(0, 2);
    let uncertain = null;
    for (const candidate of candidates) {
      const details = await placeStorePage(candidate, { language });
      if (!details) continue;
      const match = scoreGoogleMatch(ours, details);
      if (match.decision === 'match') {
        await insertSystemLink(location, candidate, 'auto', 'auto', match);
        return candidate;
      }
      if (match.decision === 'uncertain' && !uncertain) uncertain = { candidate, match };
    }
    if (uncertain) await insertSystemLink(location, uncertain.candidate, 'pending', 'auto', uncertain.match);
    return null;
  } catch (e) {
    console.error('[googlePlaceLinks] resolve failed:', e.message);
    return null;
  }
}

// ─── Admin ───────────────────────────────────────────────────────────────────

const LOCATION_FIELDS = 'id, name, address, postcode, coordinates, google_place_id, partner_id, active, city:cities(name)';

async function readLocation(locationId) {
  let { data, error } = await supabaseAdmin.from('locations').select(LOCATION_FIELDS).eq('id', locationId).maybeSingle();
  if (error && /google_place_id/.test(error.message ?? '')) ({ data, error } = await supabaseAdmin.from('locations').select(LOCATION_FIELDS.replace(', google_place_id', '')).eq('id', locationId).maybeSingle());
  if (error) throw error;
  if (!data) throw fail(404, 'not_found', 'Location not found');
  return data;
}

const ourView = (loc) => ({ id: loc.id, name: loc.name, address: loc.address ?? null, postcode: loc.postcode ?? null, city: loc.city?.name ?? null, coordinates: loc.coordinates ?? null, active: loc.active ?? null });

async function mirrorLocation(locationId, placeId, { onlyIf } = {}) {
  let q = supabaseAdmin.from('locations').update({ google_place_id: placeId }).eq('id', locationId);
  if (onlyIf) q = q.eq('google_place_id', onlyIf);
  const { error } = await q;
  if (error && !/google_place_id/.test(error.message ?? '')) throw error;
}

/** Google's current name / address on each row, read live (memory-cached, never stored). */
async function withGoogleDetails(rows) {
  return Promise.all(rows.map(async (r) => {
    const live = await placeSummary(r.place_id).catch(() => null);
    return { ...r, google_name: live?.name ?? null, google_address: live?.address ?? null };
  }));
}

/** Link state of one location for the Admin business page. */
export async function getLocationLinks(locationId) {
  const loc = await readLocation(locationId);
  const { available, rows: stored } = await readLinks(locationId);
  const rows = await withGoogleDetails(stored);
  return {
    available,
    configured: googlePlacesEnabled(),
    auto_link: autoLinkEnabled(),
    ours: ourView(loc),
    live: rows.find((r) => LIVE_STATUSES.includes(r.status)) ?? null,
    pending: rows.filter((r) => r.status === 'pending'),
    history: rows.filter((r) => BLOCKED_STATUSES.includes(r.status)),
    saved_place_id: loc.google_place_id ?? null,
  };
}

/** Admin queue: links of one status (default: pending = waiting for a decision), newest first, with our name / address next to Google's. */
export async function listLinks({ status = 'pending', limit = 100 } = {}) {
  const wanted = status === 'all' ? STATUSES : STATUSES.includes(status) ? [status] : null;
  if (!wanted) throw fail(400, 'invalid_status', `Use one of ${STATUSES.join(', ')} or all.`);
  const { data, error } = await supabaseAdmin
    .from('location_google_links')
    .select(`${LINK_FIELDS}, location:locations(id, name, address, postcode, coordinates, active, city:cities(name))`)
    .in('status', wanted)
    .order('updated_at', { ascending: false })
    .limit(Math.min(200, Math.max(1, Number(limit) || 100)));
  if (isMissingLinksTable(error)) return { available: false, configured: googlePlacesEnabled(), auto_link: autoLinkEnabled(), items: [], counts: {} };
  if (error) throw error;
  const { data: all, error: cErr } = await supabaseAdmin.from('location_google_links').select('status');
  if (cErr) throw cErr;
  const counts = Object.fromEntries(STATUSES.map((s) => [s, (all ?? []).filter((r) => r.status === s).length]));
  return {
    available: true,
    configured: googlePlacesEnabled(),
    auto_link: autoLinkEnabled(),
    counts,
    items: (await withGoogleDetails(data ?? [])).map(({ location, ...row }) => ({ ...row, ours: location ? ourView(location) : null })),
  };
}

const DECISIONS = { approve: 'approved', reject: 'rejected', unlink: 'unlinked' };
const DECISION_AUDIT = { approve: 'GOOGLE_LINK_APPROVED', reject: 'GOOGLE_LINK_REJECTED', unlink: 'GOOGLE_LINK_UNLINKED' };

/** Other live / pending rows of the location become 'unlinked' (replaced), so only one listing is ever in use. */
async function retireOthers(locationId, keepId, adminId, now) {
  const { error } = await supabaseAdmin.from('location_google_links')
    .update({ status: 'unlinked', decided_by: adminId ?? null, decided_at: now, decision_note: 'replaced', updated_at: now })
    .eq('location_id', locationId).neq('id', keepId).in('status', ['auto', 'approved', 'pending']);
  if (error) throw error;
}

/**
 * Admin decision on one link: approve (it becomes the listing in use), reject (wrong listing; never linked automatically again) or
 * unlink (removed; never linked automatically again; Admin can approve it later). Returns the location's link state.
 */
export async function decideLink(linkId, { decision, note } = {}, { adminId } = {}) {
  const status = DECISIONS[decision];
  if (!status) throw fail(400, 'invalid_decision', "Use 'approve', 'reject' or 'unlink'.");
  const reason = note == null ? null : String(note).trim().slice(0, 500) || null;
  const { data: row, error } = await supabaseAdmin.from('location_google_links').select(LINK_FIELDS).eq('id', linkId).maybeSingle();
  if (isMissingLinksTable(error)) throw fail(503, 'links_unavailable', 'Available once database migration 253 is applied.');
  if (error) throw error;
  if (!row) throw fail(404, 'not_found', 'Link not found');
  if (row.status === status) return getLocationLinks(row.location_id);
  const now = new Date().toISOString();
  if (status === 'approved') await retireOthers(row.location_id, row.id, adminId, now);
  const { error: upErr } = await supabaseAdmin.from('location_google_links')
    .update({ status, decided_by: adminId ?? null, decided_at: now, decision_note: reason, updated_at: now }).eq('id', row.id);
  if (upErr) throw upErr;
  if (status === 'approved') await mirrorLocation(row.location_id, row.place_id);
  else await mirrorLocation(row.location_id, null, { onlyIf: row.place_id });
  const loc = await readLocation(row.location_id);
  await audit(loc.partner_id, row.location_id, AUDIT_ACTION[DECISION_AUDIT[decision]], {
    actorId: adminId, actorType: ACTOR_TYPE.ADMIN, reason: reason ?? undefined,
    metadata: { link_id: row.id, place_id: row.place_id, previous_status: row.status },
  });
  return getLocationLinks(row.location_id);
}

/**
 * Admin picks a listing by hand (search result or a pasted Place ID): it becomes the approved link (also when it was rejected before),
 * any other listing in use is replaced. null = remove the listing in use (unlink). Returns { ok, error? }.
 */
export async function linkPlaceManually(locationId, placeId, { adminId } = {}) {
  const loc = await readLocation(locationId);
  const { available, rows } = await readLinks(locationId);
  if (!available) throw fail(503, 'links_unavailable', 'Available once database migration 253 is applied.');
  if (placeId == null || placeId === '') {
    const live = rows.find((r) => LIVE_STATUSES.includes(r.status));
    if (live) await decideLink(live.id, { decision: 'unlink' }, { adminId });
    else await mirrorLocation(locationId, null);
    return { ok: true };
  }
  if (typeof placeId !== 'string' || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return { ok: false, error: 'invalid_place_id' };
  if (!googlePlacesEnabled()) return { ok: false, error: 'google_not_configured' };
  const details = await placeStorePage(placeId);
  if (!details) return { ok: false, error: 'place_not_found' };
  const match = scoreGoogleMatch(oursOf(loc), details);
  const now = new Date().toISOString();
  const existing = rows.find((r) => r.place_id === placeId);
  let linkId = existing?.id;
  await retireOthers(locationId, linkId ?? '00000000-0000-0000-0000-000000000000', adminId, now);
  const patch = { status: 'approved', decided_by: adminId ?? null, decided_at: now, decision_note: null, updated_at: now, ...evidence(match) };
  if (existing) {
    const { error } = await supabaseAdmin.from('location_google_links').update(patch).eq('id', existing.id);
    if (error) throw error;
  } else {
    const { data, error } = await supabaseAdmin.from('location_google_links').insert({ location_id: locationId, place_id: placeId, source: 'admin', ...patch }).select('id').single();
    if (error) throw error;
    linkId = data.id;
  }
  await mirrorLocation(locationId, placeId);
  await audit(loc.partner_id, locationId, AUDIT_ACTION.GOOGLE_LINK_SET_BY_ADMIN, {
    actorId: adminId, actorType: ACTOR_TYPE.ADMIN,
    metadata: { link_id: linkId, place_id: placeId, previous_status: existing?.status ?? null, match_score: match.score, match_reason: match.reason },
  });
  return { ok: true };
}
