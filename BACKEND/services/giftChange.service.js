/**
 * services/giftChange.service.js
 *
 * Pre-launch QA fix (point 7, "Material changes after approval"): the
 * Gift-side counterpart of locationProfileChange.service.js. Once a Gift is
 * LIVE (its business's onboarding_status is 'live' AND the Gift itself is
 * `published`), a change to a material field (MATERIAL_GIFT_FIELDS —
 * category/price_cents/value_cents/offer_conditions_nl/en/validity_days/
 * end_date) must go through admin approval before it actually takes
 * effect. The business is never blocked — the Gift keeps selling under its
 * OLD approved terms while the change sits pending/under review. Only an
 * admin APPROVE actually writes the new values onto the real `gifts` row.
 *
 * Deliberately separate from `business.onboarding.service.js`'s pre-live
 * material-field LOCK (`assertFieldsNotLocked` — blocks editing outright
 * during `approved_awaiting_payment`/`paid_awaiting_activation`) — that's a
 * pre-live guard against the very FIRST material Gift; this is the ongoing,
 * ANY-TIME-AFTER-live moderation gate, mirroring
 * locationProfileChange.service.js's own structure so the two stay
 * consistent (same shape, same admin UX) rather than diverging.
 *
 * Since then the route covers every customer-visible Gift field, not only the material ones: REVIEWED_GIFT_FIELDS. It also covers a PAUSED
 * Gift: resuming needs no review, so an edit made while paused would otherwise reach customers unreviewed.
 */
import { pruneRemovedVideoSlides } from './lg.discoverThemes.service.js';
import { confirmGiftTranslations, TRANSLATION_MESSAGES } from './giftTranslation.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { REVIEWED_GIFT_FIELDS } from './business.onboarding.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { claimForApproval, releaseApproval, stageReviewedFields } from './changeRequest.stage.js';

const ACTIVE_STATUSES = ['pending', 'changes_requested'];

function serviceError(code, message, status = 400, extra = {}) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  Object.assign(e, extra);
  return e;
}

/**
 * The real gate, called from business.lg.service.js:updateGift. Only meaningful once approved: callers check that the business is 'live' and
 * the Gift is published or paused (a draft, or any Gift of a business still onboarding, has no approved public terms to protect yet; the
 * existing pre-live lock/unlock rules keep applying unchanged there).
 *
 * @param {string} giftId
 * @param {string} partnerId
 * @param {object} patch - the full resolved update payload (EDITABLE_FIELDS + resolved category fields), ready to write
 * @param {object} currentGift - the row's live values for at least every REVIEWED_GIFT_FIELDS key, fetched by the caller
 * @param {{ allowRevert?: boolean, baseRequestId?: string|null }} [options] - see changeRequest.stage.js
 * @returns {Promise<{ restPatch: object, changeRequest: object|null }>}
 */
export async function stageOrMergeGiftChange(giftId, partnerId, patch, currentGift, options = {}) {
  return stageReviewedFields({
    table: 'gift_change_requests',
    entityColumn: 'gift_id',
    entityId: giftId,
    partnerId,
    patch,
    current: currentGift,
    reviewedFields: REVIEWED_GIFT_FIELDS,
    ...options,
    onCreated: (row, fields) => logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.GIFT,
      entityId: row.id,
      action: AUDIT_ACTION.GIFT_CHANGE_SUBMITTED,
      actorId: partnerId,
      actorType: ACTOR_TYPE.BUSINESS_OWNER,
      metadata: { giftId, fields },
    }).catch((err) => console.error('[giftChange] audit log failed (non-fatal):', err.message)),
    onWithdrawn: (row) => logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.GIFT,
      entityId: row.id,
      action: AUDIT_ACTION.GIFT_CHANGE_WITHDRAWN,
      actorId: partnerId,
      actorType: ACTOR_TYPE.BUSINESS_OWNER,
      metadata: { giftId },
    }).catch((err) => console.error('[giftChange] audit log failed (non-fatal):', err.message)),
  });
}

/** The active request per Gift, one query for a whole list. A location can have several at once, which the single banner cannot show. */
export async function getActiveChangeRequestsForGifts(giftIds) {
  if (giftIds.length === 0) return {};
  const { data, error } = await supabaseAdmin
    .from('gift_change_requests')
    .select('id, gift_id, status, decision_note, proposed_fields')
    .in('gift_id', giftIds)
    .in('status', ACTIVE_STATUSES);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((row) => [row.gift_id, row]));
}

/**
 * The one row the business-facing banner/gift page cares about, scoped by
 * LOCATION (not a single gift id) — mirrors
 * locationProfileChange.service.js:getCurrentChangeRequestForBusiness, but
 * a location can have multiple Gifts, so this looks across all of them for
 * the most recent not-yet-dismissed request.
 */
export async function getCurrentChangeRequestForLocation(locationId) {
  const { data: gifts, error: giftsErr } = await supabaseAdmin
    .from('gifts')
    .select('id')
    .eq('location_id', locationId);
  if (giftsErr) throw giftsErr;
  const giftIds = (gifts ?? []).map((g) => g.id);
  if (giftIds.length === 0) return null;

  const { data, error } = await supabaseAdmin
    .from('gift_change_requests')
    .select('*, gift:gifts(id, title_nl, title_en)')
    .in('gift_id', giftIds)
    .is('dismissed_at', null)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Business acknowledges a TERMINAL (approved/rejected) outcome — hides the banner. */
export async function dismissGiftChangeRequest(requestId, locationId) {
  const { data: request, error: requestErr } = await supabaseAdmin
    .from('gift_change_requests')
    .select('id, gift_id')
    .eq('id', requestId)
    .maybeSingle();
  if (requestErr) throw requestErr;
  if (!request) return false;

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .select('id')
    .eq('id', request.gift_id)
    .eq('location_id', locationId)
    .maybeSingle();
  if (giftErr) throw giftErr;
  if (!gift) return false; // this Gift's change request doesn't belong to the calling location

  const { data, error } = await supabaseAdmin
    .from('gift_change_requests')
    .update({ dismissed_at: new Date().toISOString() })
    .eq('id', requestId)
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
    .from('gift_change_requests')
    .select('*, gift:gifts(id, title_nl, title_en, location:locations(id, name)), partner:partners(id, name, email)', { count: 'exact' })
    .order('requested_at', { ascending: false })
    .range(from, to);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;
  return { data: data ?? [], page, limit, total: count ?? 0 };
}

export async function getChangeRequestDetail(requestId) {
  const { data, error } = await supabaseAdmin
    .from('gift_change_requests')
    .select('*, gift:gifts(*), partner:partners(id, name, email)')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getActiveRequestOrThrow(requestId) {
  const { data, error } = await supabaseAdmin
    .from('gift_change_requests')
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
 * Approves the request — writes `proposed_fields` onto the real `gifts` row (the ONLY place those fields change post-live) and resolves the
 * request. `expectedUpdatedAt` is the version Admin reviewed.
 *
 * NOTIFICATION HOOK: same as locationProfileChange.service.js:approveChangeRequest. The business sees GiftChangeBanner in the app; an email,
 * if one is wanted, belongs at the end of this function, rejectChangeRequest and requestChangeUpdates.
 */
export async function approveChangeRequest(requestId, adminId, { expectedUpdatedAt, translationsConfirmed = false } = {}) {
  const request = await getActiveRequestOrThrow(requestId);

  const updated = await claimForApproval('gift_change_requests', request, adminId, expectedUpdatedAt);
  // A5 (after the claim, so a stale request still reports first): a change to Gift text needs complete NL + EN text and Admin's
  // confirmation before it goes live.
  let tr;
  try {
    tr = await confirmGiftTranslations(request.gift_id, { confirmed: translationsConfirmed, adminId, proposed: request.proposed_fields });
  } catch (e) {
    await releaseApproval('gift_change_requests', request);
    throw e;
  }
  if (!tr.ok) {
    await releaseApproval('gift_change_requests', request);
    throw Object.assign(new Error(TRANSLATION_MESSAGES[tr.error]), { status: 409, code: tr.error, missing: tr.missing ?? [] });
  }

  // Voucher 1.0: approving a new t.w.v. is Admin's verification of it.
  const verification = 'reference_value_cents' in request.proposed_fields
    ? { reference_value_verified_at: request.proposed_fields.reference_value_cents === null ? null : new Date().toISOString(), reference_value_verified_by: request.proposed_fields.reference_value_cents === null ? null : adminId }
    : {};

  const { error: giftErr } = await supabaseAdmin
    .from('gifts')
    .update({ ...request.proposed_fields, ...verification })
    .eq('id', request.gift_id);
  if (giftErr) {
    await releaseApproval('gift_change_requests', request);
    throw giftErr;
  }

  // #9: an approved video removal / replacement takes the old video's story slides with it.
  if ('video_url' in request.proposed_fields) await pruneRemovedVideoSlides(request.gift_id);

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: requestId,
    action: AUDIT_ACTION.GIFT_CHANGE_APPROVED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { giftId: request.gift_id, fields: Object.keys(request.proposed_fields) },
  }).catch((err) => console.error('[giftChange] audit log failed (non-fatal):', err.message));

  return updated;
}

/** Rejects — the proposed fields are discarded, nothing on `gifts` changes. */
export async function rejectChangeRequest(requestId, adminId, note) {
  const request = await getActiveRequestOrThrow(requestId);

  const { data: updated, error } = await supabaseAdmin
    .from('gift_change_requests')
    .update({ status: 'rejected', decision_note: note ?? null, resolved_by: adminId, resolved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .select('*')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: requestId,
    action: AUDIT_ACTION.GIFT_CHANGE_REJECTED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note ?? null,
    metadata: { giftId: request.gift_id },
  }).catch((err) => console.error('[giftChange] audit log failed (non-fatal):', err.message));

  return updated;
}

/** Admin asks for changes — the business sees the note and can resubmit (re-editing reopens this same row, see stageOrMergeGiftChange). */
export async function requestChangeUpdates(requestId, adminId, note) {
  const request = await getActiveRequestOrThrow(requestId);

  const { data: updated, error } = await supabaseAdmin
    .from('gift_change_requests')
    .update({ status: 'changes_requested', decision_note: note ?? null, resolved_by: adminId, updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .select('*')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: request.partner_id,
    entityType: ENTITY_TYPE.GIFT,
    entityId: requestId,
    action: AUDIT_ACTION.GIFT_CHANGE_CHANGES_REQUESTED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note ?? null,
    metadata: { giftId: request.gift_id },
  }).catch((err) => console.error('[giftChange] audit log failed (non-fatal):', err.message));

  return updated;
}
