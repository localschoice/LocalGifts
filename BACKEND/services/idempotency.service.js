/**
 * services/idempotency.service.js
 *
 * Idempotency Keys (Phase 2, TASK 5) — the general mechanism behind
 * `middleware/requireIdempotencyKey.js`. See
 * db/migrations/123_idempotent_requests.sql for the schema and the full
 * race-safety design this implements.
 *
 * Three functions, one per phase of a request's lifecycle:
 *   beginIdempotentRequest()   — call before the mutation. Atomically
 *                                 claims the (command, key) pair or tells
 *                                 you someone else already has it.
 *   finalizeIdempotentRequest() — call after the mutation produces a
 *                                 definitive response (success or a
 *                                 well-defined business/validation error).
 *                                 Persists that response as the replay
 *                                 target for future retries.
 *   releaseIdempotentRequest() — call ONLY on a genuinely unexpected
 *                                 failure (a bug, a transient
 *                                 infrastructure error) — deletes the
 *                                 placeholder row so the key is free to
 *                                 retry cleanly, rather than either (a)
 *                                 permanently caching a transient 500, or
 *                                 (b) leaving the row stuck in
 *                                 'processing' forever, which would make
 *                                 every future retry with this key 409
 *                                 indefinitely.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * @param {object} opts
 * @param {string} opts.command - one of constants/idempotency.js:IDEMPOTENT_COMMAND
 * @param {string} opts.idempotencyKey - client-supplied, from the Idempotency-Key header
 * @param {string|null} [opts.partnerId] - null for admin-initiated commands or the public unauthenticated redeem path
 * @returns {Promise<
 *   | { outcome: 'proceed', requestId: string }
 *   | { outcome: 'replay', response: { status: number, body: object } }
 *   | { outcome: 'conflict' }
 * >}
 */
export async function beginIdempotentRequest({ command, idempotencyKey, partnerId }) {
  // Atomic claim attempt — the UNIQUE(command, idempotency_key) constraint
  // is what makes this race-safe: if two requests with the same key race
  // each other here, only one INSERT can win; `ignoreDuplicates: true`
  // means the loser gets an empty result back instead of an error, same
  // "INSERT ... ON CONFLICT DO NOTHING" style webhook.service.js's
  // acquireIdempotencyLock() already uses for its own (different) concern.
  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from('idempotent_requests')
    .upsert(
      { command, idempotency_key: idempotencyKey, partner_id: partnerId ?? null, status: 'processing' },
      { onConflict: 'command,idempotency_key', ignoreDuplicates: true }
    )
    .select('id');

  if (insertErr) throw insertErr;

  if (inserted && inserted.length > 0) {
    return { outcome: 'proceed', requestId: inserted[0].id };
  }

  // Lost the race (or this is a genuine retry, arriving well after the
  // first attempt) — a row already exists. Read it to decide what to do.
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('idempotent_requests')
    .select('status, response_status, response_body')
    .eq('command', command)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (fetchErr) throw fetchErr;

  if (!existing) {
    // Vanishingly unlikely: lost the upsert race, but the row was deleted
    // (releaseIdempotentRequest) before we could read it. Safe to treat as
    // "someone else is/was handling this" rather than retry recursively.
    return { outcome: 'conflict' };
  }

  if (existing.status === 'completed') {
    return { outcome: 'replay', response: { status: existing.response_status, body: existing.response_body } };
  }

  // status === 'processing' — a concurrent request with the same key is
  // still in flight (the §14.6 UX-01 "double tap" case). Do NOT proceed.
  return { outcome: 'conflict' };
}

/**
 * Persists the real handler's response against the claimed row, so future
 * retries with the same key replay it instead of re-running the mutation.
 */
export async function finalizeIdempotentRequest(requestId, responseStatus, responseBody) {
  const { error } = await supabaseAdmin
    .from('idempotent_requests')
    .update({
      status: 'completed',
      response_status: responseStatus,
      response_body: responseBody,
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  if (error) throw error;
}

/**
 * Releases a claimed key on genuinely unexpected failure — see this
 * file's doc comment for why this deletes rather than caches or leaves
 * the row stuck. Never throws; a failure here must not mask the original
 * error the caller is already handling.
 */
export async function releaseIdempotentRequest(requestId) {
  const { error } = await supabaseAdmin.from('idempotent_requests').delete().eq('id', requestId);
  if (error) {
    console.error('[idempotency] Failed to release request row — it will stay stuck as "processing" until manually cleared:', error.message, { requestId });
  }
}
