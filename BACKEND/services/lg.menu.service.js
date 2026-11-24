/**
 * services/lg.menu.service.js
 *
 * A4 Structured Menu for the business, and the public menu for visitors. The status flow is enforced by migration 203's triggers; this
 * file gives clear errors and does the reads. Only `locations.last_published_menu_revision_id` ever reaches the public, so nothing a
 * business does here (new draft, resubmission) can change the public menu. Nothing here touches onboarding or W05 review.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { isLocationLive, LOCATION_LIVE_FIELDS } from '../lib/businessLive.js';
import { MENU_STATUS, normalizeMenuContent, hashMenuContent, menuCounts, selectPublicMenuFormats, MENU_VISIBILITY } from '../lib/structuredMenu.js';
import { countPhotos, listPhotos } from './lg.menuPhotos.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

const SUMMARY_FIELDS = 'id, location_id, revision_number, status, content_hash, source, based_on_revision_id, created_at, updated_at, confirmed_complete, submitted_at, submitted_by, reviewed_at, decision, feedback, approved_at, published_at, superseded_at';
export const REVISION_FIELDS = `${SUMMARY_FIELDS}, content, reviewed_by`;

function fail(code, message, status, extra = {}) {
  const e = new Error(message);
  e.code = code;
  e.status = status;
  Object.assign(e, extra);
  return e;
}

const withCounts = (revision) => (revision ? { ...revision, counts: menuCounts(revision.content) } : null);

async function fetchLiveState(locationId) {
  const read = (fields) => supabaseAdmin.from('locations').select(fields).eq('id', locationId).maybeSingle();
  let { data, error } = await read(`${LOCATION_LIVE_FIELDS}, last_published_menu_revision_id, menu_visibility`);
  // menu_visibility arrives with migration 225; until then every location behaves as 'both' (the previous behaviour).
  if (error && /menu_visibility/.test(error.message ?? '')) ({ data, error } = await read(`${LOCATION_LIVE_FIELDS}, last_published_menu_revision_id`));
  if (error) throw error;
  return data;
}

async function listRevisions(locationId) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .select(REVISION_FIELDS)
    .eq('location_id', locationId)
    .order('revision_number', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Everything the merchant screens need in one read. */
export async function getMerchantState(locationId) {
  const [location, revisions, photoCount] = await Promise.all([fetchLiveState(locationId), listRevisions(locationId), countPhotos(locationId)]);
  const find = (status) => revisions.find((r) => r.status === status) ?? null;
  const published = revisions.find((r) => r.id === location?.last_published_menu_revision_id) ?? null;
  const latest = revisions[0] ?? null;
  return {
    business_live: isLocationLive(location),
    photo_count: photoCount,
    // Developer Addendum 16 Nov (point 2): which formats the public page shows; choosable once LIVE and the Structured Menu is approved.
    menu_visibility: location?.menu_visibility ?? 'both',
    can_choose_visibility: isLocationLive(location) && !!published,
    draft: withCounts(find(MENU_STATUS.DRAFT)),
    in_review: withCounts(find(MENU_STATUS.IN_REVIEW)),
    // Only the newest decision needs the business's attention; an older one was already answered by a later revision.
    changes_required: latest?.status === MENU_STATUS.CHANGES_REQUIRED
      || (latest?.status === MENU_STATUS.DRAFT && revisions[1]?.status === MENU_STATUS.CHANGES_REQUIRED)
      ? withCounts(revisions.find((r) => r.status === MENU_STATUS.CHANGES_REQUIRED))
      : null,
    approved_waiting: withCounts(revisions.find((r) => r.status === MENU_STATUS.APPROVED && !r.superseded_at) ?? null),
    published: withCounts(published),
    history: revisions.map(({ content, ...r }) => ({ ...r, counts: menuCounts(content) })),
  };
}

/**
 * Opens the one editable DRAFT for a location, starting from the newest menu the business has. Frozen revisions are copied, never reopened.
 * Calling it again returns the same draft.
 */
export async function ensureDraft(locationId, actorProfileId) {
  const revisions = await listRevisions(locationId);
  const existing = revisions.find((r) => r.status === MENU_STATUS.DRAFT);
  if (existing) return withCounts(existing);

  const base = revisions[0] ?? null;
  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .insert({
      location_id: locationId,
      revision_number: (base?.revision_number ?? 0) + 1,
      content: base?.content ?? { categories: [] },
      based_on_revision_id: base?.id ?? null,
      created_by: actorProfileId ?? null,
    })
    .select(REVISION_FIELDS)
    .single();
  if (error) {
    if (error.code === '23505') throw fail('draft_conflict', 'A draft was just created. Reload and try again.', 409);
    throw error;
  }
  await supabaseAdmin.from('lg_menu_revision_events').insert({
    revision_id: data.id, location_id: locationId, action: 'draft_created', to_status: MENU_STATUS.DRAFT, actor_type: 'business', actor_id: actorProfileId ?? null,
  });
  return withCounts(data);
}

async function currentDraft(locationId, revisionId) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .select(REVISION_FIELDS)
    .eq('id', revisionId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw fail('not_found', 'Menu revision not found', 404);
  if (data.status !== MENU_STATUS.DRAFT) throw fail('revision_frozen', 'This revision is frozen. Start a new draft to make changes.', 409);
  return data;
}

/** Saves a draft. `expectedUpdatedAt` stops a second tab from silently overwriting newer work. */
export async function saveDraft(locationId, revisionId, content, expectedUpdatedAt) {
  const draft = await currentDraft(locationId, revisionId);
  if (expectedUpdatedAt && expectedUpdatedAt !== draft.updated_at) {
    throw fail('stale_draft', 'This draft was changed elsewhere. Reload and try again.', 409);
  }

  const { content: clean, errors } = normalizeMenuContent(content, locationId);
  if (errors.length) throw fail('invalid_menu', 'The menu has errors.', 422, { errors });

  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .update({ content: clean })
    .eq('id', revisionId)
    .eq('location_id', locationId)
    .eq('status', MENU_STATUS.DRAFT)
    .select(REVISION_FIELDS)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw fail('revision_frozen', 'This revision is frozen. Start a new draft to make changes.', 409);
  return withCounts(data);
}

const actorTypeOf = (role) => ({ owner: ACTOR_TYPE.BUSINESS_OWNER, manager: ACTOR_TYPE.BUSINESS_MANAGER, staff: ACTOR_TYPE.BUSINESS_STAFF }[role] ?? ACTOR_TYPE.BUSINESS_OWNER);

/** Freezes a DRAFT for review. The conditional update means a double click, or a race with another tab, can only freeze it once. */
export async function submitDraft(locationId, revisionId, { confirmed, actor }) {
  if (confirmed !== true) throw fail('confirmation_required', 'Confirm that the menu is complete and accurate.', 422);

  const draft = await currentDraft(locationId, revisionId);
  const { errors } = normalizeMenuContent(draft.content, locationId, { forSubmit: true });
  if (errors.length) throw fail('menu_incomplete', 'The menu is not complete yet.', 422, { errors });

  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .update({
      status: MENU_STATUS.IN_REVIEW,
      content_hash: hashMenuContent(draft.content),
      confirmed_complete: true,
      submitted_at: new Date().toISOString(),
      submitted_by: actor.profileId ?? null,
    })
    .eq('id', revisionId)
    .eq('location_id', locationId)
    .eq('status', MENU_STATUS.DRAFT)
    .select(REVISION_FIELDS)
    .maybeSingle();
  if (error) {
    if (error.code === '23505') throw fail('review_already_open', 'Another version of this menu is already in review.', 409);
    throw error;
  }
  if (!data) throw fail('revision_frozen', 'This revision is frozen. Start a new draft to make changes.', 409);

  await supabaseAdmin.from('lg_menu_revision_events').insert({
    revision_id: data.id, location_id: locationId, action: 'submitted', from_status: MENU_STATUS.DRAFT, to_status: MENU_STATUS.IN_REVIEW,
    actor_type: 'business', actor_id: actor.profileId ?? null,
  });
  await logAuditEvent({
    partnerId: actor.partnerId,
    entityType: ENTITY_TYPE.MENU_REVISION,
    entityId: data.id,
    action: AUDIT_ACTION.MENU_REVISION_SUBMITTED,
    actorId: actor.profileId ?? null,
    actorType: actorTypeOf(actor.role),
    metadata: { location_id: locationId, revision_number: data.revision_number, content_hash: data.content_hash },
  });
  // Hook for A2 (emails on hold): nothing is sent to Admin when a menu is submitted. The queue at /admin/menu-reviews shows it.
  return withCounts(data);
}

// ---------- public ----------

async function fetchPublishedRevision(location) {
  if (!location?.last_published_menu_revision_id) return null;
  const { data, error } = await supabaseAdmin
    .from('lg_menu_revisions')
    .select('id, location_id, status, content, published_at')
    .eq('id', location.last_published_menu_revision_id)
    .eq('location_id', location.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function groupPhotos(photos) {
  const groups = new Map();
  for (const photo of photos) {
    if (!groups.has(photo.category)) groups.set(photo.category, []);
    groups.get(photo.category).push({ id: photo.id, url: photo.url, alt: photo.alt });
  }
  return [...groups.entries()].map(([name, list]) => ({ name, photos: list }));
}

/**
 * The public Menu & Prices payload. Applies the selection rule on the server: a non-LIVE location gets `null`, which callers turn into a
 * 404, so neither format (nor a signed photo link) is reachable by API or direct link.
 */
export async function getPublicMenu(locationId) {
  const location = await fetchLiveState(locationId);
  if (!isLocationLive(location)) return null;

  const [photos, published] = await Promise.all([listPhotos(locationId), fetchPublishedRevision(location)]);
  const formats = selectPublicMenuFormats({ live: true, photoCount: photos.length, publishedRevision: published, visibility: location.menu_visibility ?? 'both' });
  const showList = formats.includes('list');

  return {
    formats,
    photo_menu: formats.includes('photos') ? { categories: groupPhotos(photos), total: photos.length } : null,
    structured_menu: showList
      ? { revision_id: published.id, published_at: published.published_at, categories: published.content.categories }
      : null,
  };
}

/** Which formats the Store Page can offer, without signing any photo links. */
export async function getPublicMenuFormats(locationId) {
  const location = await fetchLiveState(locationId);
  if (!isLocationLive(location)) return [];
  const [photoCount, published] = await Promise.all([countPhotos(locationId), fetchPublishedRevision(location)]);
  return selectPublicMenuFormats({ live: true, photoCount, publishedRevision: published, visibility: location.menu_visibility ?? 'both' });
}

/**
 * Developer Addendum 16 Nov 2026 (point 2): the business picks which formats the public page shows. Only a LIVE business with an approved
 * (published) Structured Menu can choose; it changes visibility only (nothing is deleted, no new review).
 */
export async function setMenuVisibility(locationId, visibility) {
  if (!MENU_VISIBILITY.includes(visibility)) throw fail('invalid_visibility', 'Choose both, photos or list.', 400);
  const location = await fetchLiveState(locationId);
  if (!isLocationLive(location)) throw fail('not_live', 'Only a live business can choose what its menu shows.', 409);
  if (!location.last_published_menu_revision_id) throw fail('menu_not_approved', 'Available once your Structured Menu is approved.', 409);
  const { error } = await supabaseAdmin.from('locations').update({ menu_visibility: visibility }).eq('id', locationId);
  if (error) throw error;
  return getMerchantState(locationId);
}
