/**
 * services/changeRequest.stage.js
 *
 * The staging step shared by locationProfileChange.service.js and giftChange.service.js: which fields in a save go to Admin, and how they
 * land on the one active request of a location or Gift (see the partial unique indexes of migrations 146/147). The row being edited is never
 * touched here, so the live page keeps showing approved content; only an Admin approve writes it.
 *
 * Revert. A field saved back to its live value while it is on the request leaves the request. A form that was filled from the request means
 * that when it sends the live value, so the caller opts in (`allowRevert`, or `baseRequestId` matching the active request). A form that only
 * knows the live values (the Locals Choice editor) sends them on every save, and that must not silently cancel a pending change.
 * A request with nothing left on it is withdrawn.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

const ACTIVE_STATUSES = ['pending', 'changes_requested'];
const MAX_ATTEMPTS = 4;
export const WITHDRAWN_NOTE = 'Withdrawn by the business';

const isEmpty = (value) => value === null || value === undefined || value === ''
  || (Array.isArray(value) && value.length === 0)
  || (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);

/** Key order and "nothing here" spellings removed: jsonb does not keep key order, and a form sends '' or [] where the column holds null. */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      const inner = canonical(value[key]);
      if (!isEmpty(inner)) out[key] = inner;
    }
    return out;
  }
  return value;
}

/** Re-saving a value must not open a review cycle for nothing. */
export function sameFieldValue(a, b) {
  const left = canonical(a);
  const right = canonical(b);
  return (isEmpty(left) && isEmpty(right)) || JSON.stringify(left) === JSON.stringify(right);
}

function conflict() {
  const e = new Error('This change was updated at the same moment. Reload and try again.');
  e.code = 'change_conflict';
  e.status = 409;
  return e;
}

/**
 * @param {object} args
 * @param {string} args.table - gift_change_requests or location_profile_change_requests
 * @param {string} args.entityColumn - gift_id or location_id
 * @param {string} args.entityId
 * @param {string} args.partnerId
 * @param {object} args.patch - the resolved update, ready to write
 * @param {object} args.current - the row's live values for at least every key of `reviewedFields`
 * @param {string[]} args.reviewedFields
 * @param {boolean} [args.allowRevert]
 * @param {string} [args.baseRequestId] - the request the saving form was filled from
 * @param {(row: object, fields: string[]) => Promise<void>} args.onCreated
 * @param {(row: object) => Promise<void>} args.onWithdrawn
 * @returns {Promise<{ restPatch: object, changeRequest: object|null }>} `restPatch` is written at once by the caller. `changeRequest` is the
 *   active request after this save, or null when there is none.
 */
export async function stageReviewedFields({ table, entityColumn, entityId, partnerId, patch, current, reviewedFields, allowRevert = false, baseRequestId = null, onCreated, onWithdrawn }) {
  const restPatch = {};
  const changed = {};
  const backToLive = [];
  for (const [key, value] of Object.entries(patch)) {
    if (!reviewedFields.includes(key)) restPatch[key] = value;
    else if (sameFieldValue(value, current[key])) backToLive.push(key);
    else changed[key] = value;
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { data: existing, error: existingErr } = await supabaseAdmin
      .from(table)
      .select('*')
      .eq(entityColumn, entityId)
      .in('status', ACTIVE_STATUSES)
      .maybeSingle();
    if (existingErr) throw existingErr;

    if (!existing) {
      if (Object.keys(changed).length === 0) return { restPatch, changeRequest: null };

      const previousFields = {};
      for (const key of Object.keys(changed)) previousFields[key] = current[key] ?? null;
      const { data: inserted, error: insertErr } = await supabaseAdmin
        .from(table)
        .insert({ [entityColumn]: entityId, partner_id: partnerId, status: 'pending', proposed_fields: changed, previous_fields: previousFields })
        .select('*')
        .single();
      if (insertErr?.code === '23505') continue; // a second save opened the request first: merge into it
      if (insertErr) throw insertErr;

      await onCreated(inserted, Object.keys(changed));
      return { restPatch, changeRequest: inserted };
    }

    // A field already tracked keeps its original baseline, the true "old value" from when this cycle opened, never a later edit. A field
    // new to this cycle takes its baseline from the live row, never from an earlier unapproved edit.
    const proposed = { ...existing.proposed_fields, ...changed };
    const previous = { ...existing.previous_fields };
    for (const key of Object.keys(changed)) {
      if (!(key in previous)) previous[key] = current[key] ?? null;
    }
    if (allowRevert || (baseRequestId && baseRequestId === existing.id)) {
      for (const key of backToLive) {
        delete proposed[key];
        delete previous[key];
      }
    }

    // Saving what is already on the request changes nothing, and must not reopen one Admin sent back.
    if (sameFieldValue(proposed, existing.proposed_fields) && Object.keys(proposed).length === Object.keys(existing.proposed_fields).length) {
      return { restPatch, changeRequest: existing };
    }

    const now = new Date().toISOString();
    const withdrawn = Object.keys(proposed).length === 0;
    const update = withdrawn
      ? { status: 'rejected', decision_note: WITHDRAWN_NOTE, resolved_at: now, dismissed_at: now, updated_at: now }
      // Reopens a `changes_requested` row: a resubmit after feedback is a new attempt.
      : { proposed_fields: proposed, previous_fields: previous, status: 'pending', decision_note: null, resolved_by: null, resolved_at: null, updated_at: now };

    // Conditional on the row as read: two saves at once must not lose one of them, and neither may land on a request Admin just decided.
    const { data: updated, error: updateErr } = await supabaseAdmin
      .from(table)
      .update(update)
      .eq('id', existing.id)
      .eq('updated_at', existing.updated_at)
      .in('status', ACTIVE_STATUSES)
      .select('*');
    if (updateErr) throw updateErr;
    if (!updated?.length) continue;

    if (withdrawn) {
      await onWithdrawn(updated[0]);
      return { restPatch, changeRequest: null };
    }
    return { restPatch, changeRequest: updated[0] };
  }
  throw conflict();
}

/**
 * Takes a request for approval before anything is applied. Conditional on the version Admin looked at, so an edit that arrives while the
 * page is open is not published unseen, and only one of two clicks gets through.
 *
 * @param {string} table
 * @param {object} request - the row as read
 * @param {string} adminId
 * @param {string} [expectedUpdatedAt] - `updated_at` as served to Admin's page
 * @returns {Promise<object>} the approved row
 * @throws 409 `request_changed` when the request is no longer what Admin reviewed
 */
export async function claimForApproval(table, request, adminId, expectedUpdatedAt) {
  const changedSince = () => {
    const e = new Error('The business changed this request while you were reviewing it. Reload to see the latest version.');
    e.code = 'request_changed';
    e.status = 409;
    return e;
  };
  if (expectedUpdatedAt && expectedUpdatedAt !== request.updated_at) throw changedSince();

  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from(table)
    .update({ status: 'approved', resolved_by: adminId, resolved_at: now, updated_at: now })
    .eq('id', request.id)
    .eq('updated_at', request.updated_at)
    .in('status', ACTIVE_STATUSES)
    .select('*');
  if (error) throw error;
  if (!data?.length) throw changedSince();
  return data[0];
}

/** Puts a claimed request back when writing its fields failed: it must not read as approved with nothing applied. */
export async function releaseApproval(table, request) {
  const { error } = await supabaseAdmin
    .from(table)
    .update({ status: request.status, resolved_by: request.resolved_by ?? null, resolved_at: request.resolved_at ?? null, updated_at: request.updated_at })
    .eq('id', request.id);
  if (error) console.error(`[changeRequest] could not release ${table} ${request.id} after a failed approve:`, error.message);
}
