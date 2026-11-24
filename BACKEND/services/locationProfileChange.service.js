/**
 * services/locationProfileChange.service.js
 *
 * Direct client request (2026-09-16): once a business is LIVE, a change to
 * an "important" detail (MATERIAL_LOCATION_FIELDS — name/category/
 * main_category_id/address/city_id/coordinates) must go through admin
 * approval before it actually takes effect. The business is never blocked
 * — it keeps operating under its OLD identity, fully live, while the
 * change sits pending/under review. Only an admin APPROVE actually writes
 * the new values onto the real `locations` row.
 *
 * This is deliberately separate from `business.onboarding.service.js`'s
 * pre-live material-field LOCK (`assertFieldsNotLocked` — blocks editing
 * outright during `approved_awaiting_payment`/`paid_awaiting_activation`)
 * and from the one-time "does approved data still match current data"
 * snapshot check at Confirm Go Live. Both of those are pre-live guards
 * against a business's very FIRST material profile; this is the ongoing,
 * ANY-TIME-AFTER-live moderation gate the client explicitly asked for on
 * top of them — a real, new mechanism, not a variant of either.
 *
 * Since then the route covers every customer-visible location field, not only the material ones: REVIEWED_LOCATION_FIELDS, which also takes
 * in the A4 weekly hours and gallery. Photos in a request are files that already exist in storage, so a file is only removed once no
 * approved or proposed list needs it: on approve the replaced ones, on reject the proposed ones.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { REVIEWED_LOCATION_FIELDS } from './business.onboarding.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { claimForApproval, releaseApproval, stageReviewedFields } from './changeRequest.stage.js';
import { deleteLocationImage } from '../lib/storage.js';

const ACTIVE_STATUSES = ['pending', 'changes_requested'];

function serviceError(code, message, status = 400, extra = {}) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  Object.assign(e, extra);
  return e;
}

/**
 * The real gate, called from business.profile.service.js:updateProfile and the hours and gallery writes. Only meaningful for a LIVE business:
 * callers check `onboardingStatus === 'live'` themselves (a business still onboarding has no live identity to protect yet; its own pre-live
 * lock/unlock rules keep applying unchanged).
 *
 * @param {string} locationId
 * @param {string} partnerId
 * @param {object} patch - resolved fields, ready to write
 * @param {object} currentLocation - the row's live values for at least every REVIEWED_LOCATION_FIELDS key in `patch`
 * @param {{ allowRevert?: boolean, baseRequestId?: string|null }} [options] - see changeRequest.stage.js
 * @returns {Promise<{ restPatch: object, changeRequest: object|null }>} `restPatch` is what the caller still writes to `locations`;
 *   `changeRequest` is the active request after this save, if any.
 */
export async function stageOrMergeProfileChange(locationId, partnerId, patch, currentLocation, options = {}) {
  return stageReviewedFields({
    table: 'location_profile_change_requests',
    entityColumn: 'location_id',
    entityId: locationId,
    partnerId,
    patch,
    current: currentLocation,
    reviewedFields: REVIEWED_LOCATION_FIELDS,
    ...options,
    onCreated: (row, fields) => logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.LOCATION,
      entityId: row.id,
      action: AUDIT_ACTION.PROFILE_CHANGE_SUBMITTED,
      actorId: partnerId,
      actorType: ACTOR_TYPE.BUSINESS_OWNER,
      metadata: { locationId, fields },
    }).catch((err) => console.error('[locationProfileChange] audit log failed (non-fatal):', err.message)),
    onWithdrawn: (row) => logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.LOCATION,
      entityId: row.id,
      action: AUDIT_ACTION.PROFILE_CHANGE_WITHDRAWN,
      actorId: partnerId,
      actorType: ACTOR_TYPE.BUSINESS_OWNER,
      metadata: { locationId },
    }).catch((err) => console.error('[locationProfileChange] audit log failed (non-fatal):', err.message)),
  });
}

/** The pending/changes_requested request of this location, or null. What the business's own forms show instead of the live values. */
export async function getActiveChangeRequest(locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .select('*')
    .eq('location_id', locationId)
    .in('status', ACTIVE_STATUSES)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Only files in this location's own folder, and a failed delete never fails the decision: at worst an unused file stays behind. */
async function removeUnusedFiles(locationId, urls) {
  for (const url of urls) {
    if (!url.includes(`/location-images/${locationId}/`)) continue;
    try {
      await deleteLocationImage(url);
    } catch (err) {
      console.error('[locationProfileChange] storage delete failed (non-fatal):', err.message);
    }
  }
}

async function getLiveImages(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select('images').eq('id', locationId).maybeSingle();
  if (error) throw error;
  return Array.isArray(data?.images) ? data.images : [];
}

/**
 * The one row the business-facing banner/profile page cares about — the
 * current active (pending/changes_requested) request, or the most recent
 * TERMINAL one not yet dismissed (so a fresh approve/reject is shown at
 * least once before disappearing).
 */
export async function getCurrentChangeRequestForBusiness(locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .select('*')
    .eq('location_id', locationId)
    .is('dismissed_at', null)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Business acknowledges a TERMINAL (approved/rejected) outcome — hides the
 * banner. A no-op (not an error) if called on a still-active request; the
 * business genuinely can't dismiss those, they resolve only via an admin
 * decision.
 */
export async function dismissChangeRequest(requestId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .update({ dismissed_at: new Date().toISOString() })
    .eq('id', requestId)
    .eq('location_id', locationId)
    .in('status', ['approved', 'rejected'])
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

// ─── Admin-facing ───────────────────────────────────────────────────────────

export async function listChangeRequests({ status, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from('location_profile_change_requests')
    .select('*, location:locations(id, name), partner:partners(id, name, email)', { count: 'exact' })
    .order('requested_at', { ascending: false })
    .range(from, to);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;
  return { data: data ?? [], page, limit, total: count ?? 0 };
}

export async function getChangeRequestDetail(requestId) {
  const { data, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .select('*, location:locations(*), partner:partners(id, name, email)')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getActiveRequestOrThrow(requestId) {
  const { data, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('not_found', 'Change request not found', 404);
  if (!ACTIVE_STATUSES.includes(data.status)) {
    throw serviceError('already_resolved', `This request was already ${data.status}`, 409);
  }
  return data;
}

/**
 * Approves the request — writes `proposed_fields` onto the real `locations` row (the ONLY place these fields change once live) and resolves
 * the request. `expectedUpdatedAt` is the version Admin reviewed.
 *
 * NOTIFICATION HOOK: no email goes out for approve/reject/changes requested on this request type yet; the business sees ProfileChangeBanner
 * in the app. If one is wanted, it belongs at the end of this function, rejectChangeRequest and requestChangeUpdates.
 */
export async function approveChangeRequest(requestId, adminId, { expectedUpdatedAt } = {}) {
  const request = await getActiveRequestOrThrow(requestId);
  const updated = await claimForApproval('location_profile_change_requests', request, adminId, expectedUpdatedAt);

  const proposesPhotos = Array.isArray(request.proposed_fields.images);
  const liveImages = proposesPhotos ? await getLiveImages(request.location_id) : [];

  const { error: locationErr } = await supabaseAdmin
    .from('locations')
    .update(request.proposed_fields)
    .eq('id', request.location_id);
  if (locationErr) {
    await releaseApproval('location_profile_change_requests', request);
    throw locationErr;
  }

  if (proposesPhotos) await removeUnusedFiles(request.location_id, liveImages.filter((url) => !request.proposed_fields.images.includes(url)));

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.LOCATION,
    entityId: requestId,
    action: AUDIT_ACTION.PROFILE_CHANGE_APPROVED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { locationId: request.location_id, fields: Object.keys(request.proposed_fields) },
  }).catch((err) => console.error('[locationProfileChange] audit log failed (non-fatal):', err.message));

  return updated;
}

/** Rejects — the proposed fields are discarded, nothing on `locations` changes. */
export async function rejectChangeRequest(requestId, adminId, note) {
  const request = await getActiveRequestOrThrow(requestId);

  const { data: updated, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .update({ status: 'rejected', decision_note: note ?? null, resolved_by: adminId, resolved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .select('*')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.LOCATION,
    entityId: requestId,
    action: AUDIT_ACTION.PROFILE_CHANGE_REJECTED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note ?? null,
    metadata: { locationId: request.location_id },
  }).catch((err) => console.error('[locationProfileChange] audit log failed (non-fatal):', err.message));

  // Photos uploaded for this request were never public and nothing refers to them any more.
  if (Array.isArray(request.proposed_fields.images)) {
    const liveImages = await getLiveImages(request.location_id);
    await removeUnusedFiles(request.location_id, request.proposed_fields.images.filter((url) => !liveImages.includes(url)));
  }

  return updated;
}

/** Admin asks for changes — the business sees the note and can resubmit (re-editing reopens this same row, see stageOrMergeProfileChange). */
export async function requestChangeUpdates(requestId, adminId, note) {
  const request = await getActiveRequestOrThrow(requestId);

  const { data: updated, error } = await supabaseAdmin
    .from('location_profile_change_requests')
    .update({ status: 'changes_requested', decision_note: note ?? null, resolved_by: adminId, updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .select('*')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.LOCATION,
    entityId: requestId,
    action: AUDIT_ACTION.PROFILE_CHANGE_CHANGES_REQUESTED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note ?? null,
    metadata: { locationId: request.location_id },
  }).catch((err) => console.error('[locationProfileChange] audit log failed (non-fatal):', err.message));

  return updated;
}
