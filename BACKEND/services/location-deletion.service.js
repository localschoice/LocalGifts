/**
 * services/location-deletion.service.js
 *
 * Business OS "Request removal" flow, mirroring account-deletion.service.js's
 * customer flow but for a partner's location. Flow:
 *
 *   partner → requestLocationDeletion() → password re-verified, blocked if
 *                                          any order is still in flight,
 *                                          inserts a pending request
 *   admin   → approveLocationDeletionRequest() → hard-deletes the location
 *                                          (existing FK cascades remove its
 *                                          offers/deals/cart/orders/etc —
 *                                          see 088_orders_schema.sql and
 *                                          friends), emails the partner
 *   admin   → rejectLocationDeletionRequest()  → emails the partner
 *
 * Unlike account deletion (soft, reversible via profiles.status), this is a
 * genuine hard delete on approval — so both the request and the approval
 * re-check for active orders, since time can pass between the two and new
 * orders could have come in.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { verifyCustomerPassword } from './account-deletion.service.js';
import { countActiveOrdersForLocation } from './order.service.js';
import { LOCATION_DELETION_REQUEST_STATUS } from '../constants/locationDeletion.js';
import {
  sendLocationDeletionApprovedEmail,
  sendLocationDeletionRejectedEmail,
} from '../lib/email.js';

const REQUEST_FIELDS =
  'id, location_id, partner_id, status, reason, decision_note, resolved_by, requested_at, resolved_at, created_at';

function serviceError(code, message, status = 400, extra = {}) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  Object.assign(e, extra);
  return e;
}

// ─── Partner-facing ───────────────────────────────────────────────────────────

/**
 * Creates a pending removal request for this location. Throws with:
 *   .code === 'invalid_password'    — re-auth failed
 *   .code === 'active_orders_exist' — order(s) still need the Location's
 *                                     attention first (.activeOrdersCount set)
 *   .code === 'already_pending'     — a request is already open (relies on
 *                                     the partial unique index)
 */
export async function requestLocationDeletion(locationId, partnerId, { email, password, reason }) {
  const passwordOk = await verifyCustomerPassword(email, password);
  if (!passwordOk) {
    throw serviceError('invalid_password', 'Incorrect password', 401);
  }

  const activeOrdersCount = await countActiveOrdersForLocation(locationId);
  if (activeOrdersCount > 0) {
    throw serviceError(
      'active_orders_exist',
      `This location has ${activeOrdersCount} active order${activeOrdersCount === 1 ? '' : 's'} — resolve them before requesting removal.`,
      409,
      { activeOrdersCount }
    );
  }

  const { error: insertErr } = await supabaseAdmin
    .from('location_deletion_requests')
    .insert({ location_id: locationId, partner_id: partnerId, reason: reason?.trim() || null });

  if (insertErr) {
    if (insertErr.code === '23505') {
      throw serviceError('already_pending', 'A removal request is already pending for this location', 409);
    }
    throw insertErr;
  }
}

// ─── Admin-facing ─────────────────────────────────────────────────────────────

async function fetchLocationsByIds(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from('locations').select('id, name, partner_id').in('id', ids);
  if (error) throw error;
  return new Map((data ?? []).map((l) => [l.id, l]));
}

async function fetchPartnersByIds(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from('partners').select('id, name, email').in('id', ids);
  if (error) throw error;
  return new Map((data ?? []).map((p) => [p.id, p]));
}

/**
 * Unpaginated, joined listing — merged with account deletion requests by
 * deletion-requests.service.js before pagination happens there.
 */
export async function listLocationDeletionRequests({ status } = {}) {
  let query = supabaseAdmin
    .from('location_deletion_requests')
    .select(REQUEST_FIELDS)
    .order('requested_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) throw error;

  const rows = data ?? [];
  const locationById = await fetchLocationsByIds(rows.map((r) => r.location_id));
  const partnerById = await fetchPartnersByIds(rows.map((r) => r.partner_id));

  return rows.map((r) => ({
    ...r,
    kind: 'location',
    location_name: locationById.get(r.location_id)?.name ?? null,
    partner_name: partnerById.get(r.partner_id)?.name ?? null,
    partner_email: partnerById.get(r.partner_id)?.email ?? null,
  }));
}

async function getRequestById(requestId) {
  const { data, error } = await supabaseAdmin
    .from('location_deletion_requests')
    .select(REQUEST_FIELDS)
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Approves a location removal request: re-checks for active orders (in case
 * some came in since the request was filed), hard-deletes the location
 * (cascades to its offers/deals/cart/orders/etc.), then emails the partner.
 */
export async function approveLocationDeletionRequest(requestId, adminId) {
  const request = await getRequestById(requestId);
  if (!request) return { error: 'not_found' };
  if (request.status !== LOCATION_DELETION_REQUEST_STATUS.PENDING) return { error: 'already_resolved' };

  const { data: location, error: locationErr } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .eq('id', request.location_id)
    .maybeSingle();
  if (locationErr) throw locationErr;
  if (!location) return { error: 'not_found' };

  const activeOrdersCount = await countActiveOrdersForLocation(request.location_id);
  if (activeOrdersCount > 0) {
    return { error: 'active_orders_exist', activeOrdersCount };
  }

  const { data: partner } = await supabaseAdmin
    .from('partners')
    .select('id, name, email')
    .eq('id', location.partner_id)
    .maybeSingle();

  const { error: deleteErr } = await supabaseAdmin.from('locations').delete().eq('id', request.location_id);
  if (deleteErr) throw deleteErr;

  const { error: resolveErr } = await supabaseAdmin
    .from('location_deletion_requests')
    .update({
      status:      LOCATION_DELETION_REQUEST_STATUS.APPROVED,
      resolved_by: adminId,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', requestId);
  if (resolveErr) throw resolveErr;

  if (partner?.email) {
    // Awaited — same serverless "fire-and-forget doesn't actually fire" fix
    // as the auth verification emails (customer.auth.service.js's own
    // updated comment has the full writeup).
    try {
      await sendLocationDeletionApprovedEmail({ to: partner.email, name: partner.name, locationName: location.name });
    } catch (err) {
      console.error('[location-deletion] Failed to send approval email (non-fatal):', err.message);
    }
  }

  return { ok: true };
}

/**
 * Rejects a location removal request — the location is left untouched,
 * the partner is emailed with the admin's note (if provided).
 */
export async function rejectLocationDeletionRequest(requestId, adminId, note) {
  const request = await getRequestById(requestId);
  if (!request) return { error: 'not_found' };
  if (request.status !== LOCATION_DELETION_REQUEST_STATUS.PENDING) return { error: 'already_resolved' };

  const { data: location } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .eq('id', request.location_id)
    .maybeSingle();

  const { data: partner } = location
    ? await supabaseAdmin.from('partners').select('id, name, email').eq('id', location.partner_id).maybeSingle()
    : { data: null };

  const { error: resolveErr } = await supabaseAdmin
    .from('location_deletion_requests')
    .update({
      status:        LOCATION_DELETION_REQUEST_STATUS.REJECTED,
      decision_note: note ?? null,
      resolved_by:   adminId,
      resolved_at:   new Date().toISOString(),
    })
    .eq('id', requestId);
  if (resolveErr) throw resolveErr;

  if (partner?.email) {
    sendLocationDeletionRejectedEmail({
      to: partner.email,
      name: partner.name,
      locationName: location?.name,
      note,
    }).catch((err) => console.error('[location-deletion] Failed to send rejection email (non-fatal):', err.message));
  }

  return { ok: true };
}
