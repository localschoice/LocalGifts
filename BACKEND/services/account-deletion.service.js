/**
 * services/account-deletion.service.js
 *
 * Customer account deletion goes through admin review rather than an
 * immediate self-serve delete. Flow:
 *
 *   customer  → requestAccountDeletion()  → profiles.status='deletion_requested'
 *   admin     → approveDeletionRequest()  → revokes passes, hard-deletes the
 *                                            auth user (cascades to profiles),
 *                                            emails the customer
 *   admin     → rejectDeletionRequest()   → reverts profiles.status, emails the customer
 *
 * profiles.id REFERENCES auth.users(id) ON DELETE CASCADE, so deleting the
 * auth user removes the profile row too. payments.customer_id and
 * passes.customer_id are ON DELETE SET NULL, so payment/pass history survives
 * (just no longer attributable to a person) — and the email address is freed
 * up for a future signup.
 */

import supabase from '../config/supabase.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { DELETION_REQUEST_STATUS, PROFILE_STATUS } from '../constants/accountDeletion.js';
import {
  sendAccountDeletionApprovedEmail,
  sendAccountDeletionRejectedEmail,
} from '../lib/email.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';

const REQUEST_FIELDS =
  'id, customer_id, status, reason, decision_note, resolved_by, requested_at, resolved_at, created_at';

// ─── Customer-facing ──────────────────────────────────────────────────────────

/**
 * Verifies a customer's password by attempting a real sign-in.
 * Returns true/false — never throws on bad credentials.
 */
export async function verifyCustomerPassword(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

/**
 * Creates a pending deletion request for this customer and flags the profile.
 * Throws with `.code === 'already_pending'` if one is already open (relies on
 * the partial unique index on account_deletion_requests).
 */
export async function requestAccountDeletion(customerId, reason) {
  const { error: insertErr } = await supabaseAdmin
    .from('account_deletion_requests')
    .insert({ customer_id: customerId, reason: reason ?? null });

  if (insertErr) {
    if (insertErr.code === '23505') {
      const err = new Error('already_pending');
      err.code = 'already_pending';
      throw err;
    }
    throw insertErr;
  }

  const { error: profileErr } = await supabaseAdmin
    .from('profiles')
    .update({ status: PROFILE_STATUS.DELETION_REQUESTED })
    .eq('id', customerId);

  if (profileErr) throw profileErr;

  createActivity({
    customerId,
    type:        ACTIVITY_TYPE.ACCOUNT_DELETION_REQUESTED,
    title:       'Account deletion requested',
    description: reason || 'Awaiting admin review',
  });
}

// ─── Admin-facing ─────────────────────────────────────────────────────────────

async function fetchProfilesByIds(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email')
    .in('id', ids);

  if (error) throw error;
  return new Map((data ?? []).map((p) => [p.id, p]));
}

/**
 * Lists deletion requests for the admin panel, newest first, joined with the
 * customer's name/email (fetched separately — no FK to embed via PostgREST).
 */
export async function getDeletionRequestsList({ status, page = 1, limit = 20 } = {}) {
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from('account_deletion_requests')
    .select(REQUEST_FIELDS, { count: 'exact' })
    .order('requested_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;

  const profileById = await fetchProfilesByIds((data ?? []).map((r) => r.customer_id));

  return {
    data: (data ?? []).map((r) => ({
      ...r,
      customer_name:  profileById.get(r.customer_id)?.name  ?? null,
      customer_email: profileById.get(r.customer_id)?.email ?? null,
    })),
    total: count ?? 0,
    page,
    limit,
  };
}

/**
 * Unpaginated, joined listing — merged with location deletion requests by
 * deletion-requests.service.js before pagination happens there.
 */
export async function listAccountDeletionRequests({ status } = {}) {
  let query = supabaseAdmin
    .from('account_deletion_requests')
    .select(REQUEST_FIELDS)
    .order('requested_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) throw error;

  const profileById = await fetchProfilesByIds((data ?? []).map((r) => r.customer_id));

  return (data ?? []).map((r) => ({
    ...r,
    kind:           'account',
    customer_name:  profileById.get(r.customer_id)?.name  ?? null,
    customer_email: profileById.get(r.customer_id)?.email ?? null,
  }));
}

async function getRequestById(requestId) {
  const { data, error } = await supabaseAdmin
    .from('account_deletion_requests')
    .select(REQUEST_FIELDS)
    .eq('id', requestId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Approves a deletion request:
 *   - revokes any active passes
 *   - hard-deletes the Supabase Auth user, which cascades to the profiles row
 *     (payments/passes keep their history, customer_id just goes NULL)
 *   - emails the customer at their pre-deletion email address
 */
export async function approveDeletionRequest(requestId, adminId) {
  const request = await getRequestById(requestId);
  if (!request) return { error: 'not_found' };
  if (request.status !== DELETION_REQUEST_STATUS.PENDING) return { error: 'already_resolved' };

  const { data: profile, error: profileFetchErr } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email')
    .eq('id', request.customer_id)
    .maybeSingle();

  if (profileFetchErr) throw profileFetchErr;
  if (!profile) return { error: 'not_found' };

  // Revoke any active passes so GET /api/customer/pass and QR validation fail immediately.
  const { error: passErr } = await supabaseAdmin
    .from('passes')
    .update({ status: 'invalid' })
    .eq('customer_id', request.customer_id)
    .eq('status', 'active');

  if (passErr) throw passErr;

  // Hard-deletes the auth user; profiles.id ON DELETE CASCADE removes the
  // profile row with it, freeing the email address for a future signup.
  const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(request.customer_id);
  if (deleteErr) throw deleteErr;

  const { error: resolveErr } = await supabaseAdmin
    .from('account_deletion_requests')
    .update({
      status:      DELETION_REQUEST_STATUS.APPROVED,
      resolved_by: adminId,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  if (resolveErr) throw resolveErr;

  // Awaited — same serverless "fire-and-forget doesn't actually fire" fix
  // as the auth verification emails (customer.auth.service.js's own
  // updated comment has the full writeup); an un-awaited promise here has
  // no guarantee of completing once this function's response is sent.
  try {
    await sendAccountDeletionApprovedEmail({ to: profile.email, name: profile.name });
  } catch (err) {
    console.error('[account-deletion] Failed to send approval email (non-fatal):', err.message);
  }

  createActivity({
    customerId:  request.customer_id,
    type:        ACTIVITY_TYPE.ACCOUNT_DELETION_APPROVED,
    title:       'Account deletion approved',
    description: 'Your account has been deleted',
  });

  return { ok: true };
}

/**
 * Rejects a deletion request: reverts the profile to active and emails the
 * customer with the admin's note (if provided).
 */
export async function rejectDeletionRequest(requestId, adminId, note) {
  const request = await getRequestById(requestId);
  if (!request) return { error: 'not_found' };
  if (request.status !== DELETION_REQUEST_STATUS.PENDING) return { error: 'already_resolved' };

  const { data: profile, error: profileFetchErr } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email')
    .eq('id', request.customer_id)
    .maybeSingle();

  if (profileFetchErr) throw profileFetchErr;

  const { error: profileErr } = await supabaseAdmin
    .from('profiles')
    .update({ status: PROFILE_STATUS.ACTIVE })
    .eq('id', request.customer_id);

  if (profileErr) throw profileErr;

  const { error: resolveErr } = await supabaseAdmin
    .from('account_deletion_requests')
    .update({
      status:        DELETION_REQUEST_STATUS.REJECTED,
      decision_note: note ?? null,
      resolved_by:   adminId,
      resolved_at:   new Date().toISOString(),
    })
    .eq('id', requestId);

  if (resolveErr) throw resolveErr;

  if (profile) {
    // Awaited — see approveAccountDeletion's own comment just above for why.
    try {
      await sendAccountDeletionRejectedEmail({ to: profile.email, name: profile.name, note });
    } catch (err) {
      console.error('[account-deletion] Failed to send rejection email (non-fatal):', err.message);
    }
  }

  createActivity({
    customerId:  request.customer_id,
    type:        ACTIVITY_TYPE.ACCOUNT_DELETION_REJECTED,
    title:       'Account deletion request rejected',
    description: note || 'Your account remains active',
  });

  return { ok: true };
}
