/**
 * services/engagement.service.js
 *
 * Member x Location Rank + Engagement Engine (Module D). See
 * 113/114_member_location_*.sql and docs/PLAN_client_5_priorities.md Module D.
 *
 * ⚠ Naming collision: this is a customer-loyalty Rank per Member x Location
 * (New/Visited/Returned/Regular/Top Local) — a completely different concept
 * from the content-ranking rankLocationDeals()/scoreMatch() in
 * services/matching.service.js (which deals to surface to a customer). Do
 * not confuse the two; nothing here should ever import from or extend
 * matching.service.js.
 *
 * Every downstream computation (rank, engagement) reads only from
 * member_location_activity_events — never re-derives anything from
 * orders/scan_logs/claims directly. Call sites: order.service.js
 * (markOrderPlaced / handleOrderWebhook), validate.controller.js
 * (validatePass, result='Active'), business.claims.service.js +
 * vendor.claims.service.js (resolveClaim, status='accepted').
 *
 * Visibility: rank/engagement are admin-only (see §6 of the brief) — never
 * join member_location_relationships into a customer/vendor-facing
 * response.
 *
 * Exports:
 *   recordValidActivity() — idempotent ingest + inline rank recompute
 *   computeRank()          — pure, isolated for easy threshold tuning
 *   computeEngagement()    — pure, isolated for easy threshold tuning
 *   getEffectiveActivityWindowDays() — location override ?? category default ?? fallback
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { MEMBER_LOCATION_RANK, DEFAULT_ACTIVITY_WINDOW_DAYS } from '../constants/engagement.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

// ── Rank ─────────────────────────────────────────────────────────────────

/**
 * PLACEHOLDER thresholds — needs client sign-off (docs/PLAN_client_5_
 * priorities.md's open question #3 / brief §8.1). Isolated here so tuning
 * this later is a constants change, not a rebuild — do not inline these
 * numbers elsewhere. The real version almost certainly also needs a time
 * dimension (e.g. "Regular" sustained over N months, not just a raw count)
 * per the client's qualitative description.
 */
export function computeRank({ valid_activity_count, first_valid_activity_at, last_valid_activity_at }) {
  if (!valid_activity_count || valid_activity_count === 0) return MEMBER_LOCATION_RANK.NEW;
  if (valid_activity_count === 1) return MEMBER_LOCATION_RANK.VISITED;
  if (valid_activity_count === 2) return MEMBER_LOCATION_RANK.RETURNED;
  if (valid_activity_count >= 3 && valid_activity_count < 8) return MEMBER_LOCATION_RANK.REGULAR;
  return MEMBER_LOCATION_RANK.TOP_LOCAL; // valid_activity_count >= 8, PLACEHOLDER
}

// ── Engagement ───────────────────────────────────────────────────────────

function daysBetween(fromIso, toDate) {
  if (!fromIso) return Infinity;
  const ms = toDate.getTime() - new Date(fromIso).getTime();
  return ms / (1000 * 60 * 60 * 24);
}

/**
 * PLACEHOLDER scoring — needs client sign-off (same open question as
 * Rank's thresholds; the "coffee shop vs. hairdresser" example from the
 * client's brief, §8.2). windowDays is the *effective* window — see
 * getEffectiveActivityWindowDays().
 */
export function computeEngagement({ last_valid_activity_at, activityCountInWindow, windowDays, now = new Date() }) {
  const daysSinceLast = daysBetween(last_valid_activity_at, now);
  if (activityCountInWindow >= 2) return 'high';
  if (activityCountInWindow >= 1 || daysSinceLast <= windowDays * 2) return 'mid';
  return 'low';
}

/**
 * Effective Activity Window for a location = its own override, else its
 * main category's default, else the hardcoded final fallback. Both config
 * fields are admin-only (113_member_location_relationships.sql §1.1).
 */
export async function getEffectiveActivityWindowDays(locationId) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .select('activity_window_days_override, main_category:main_categories(default_activity_window_days)')
    .eq('id', locationId)
    .maybeSingle();
  if (error) throw error;

  return (
    location?.activity_window_days_override ??
    location?.main_category?.default_activity_window_days ??
    DEFAULT_ACTIVITY_WINDOW_DAYS
  );
}

// ── Ingestion ────────────────────────────────────────────────────────────

/**
 * Records one verified activity event for a Member x Location pair.
 * Idempotent — the unique constraint on (source, source_ref_id) absorbs
 * webhook retries / duplicate calls, so calling this twice for the same
 * order/scan/claim is a no-op the second time. Upserts
 * member_location_relationships, appends the activity event, then
 * recomputes that one relationship's Rank inline — cheap (a counter
 * comparison), so it doesn't need a background sweep like Engagement does.
 *
 * @param {object} opts
 * @param {string} opts.customerId  - profiles.id
 * @param {string} opts.locationId  - locations.id
 * @param {'order'|'check_in'|'redemption'} opts.source
 * @param {string} opts.sourceRefId - orders.id / scan_logs.id / claims.id
 * @param {string|Date} opts.occurredAt
 * @returns {Promise<object|null>} the updated relationship row, or null if
 *   the event was a duplicate (already recorded) or inputs were incomplete
 */
export async function recordValidActivity({ customerId, locationId, source, sourceRefId, occurredAt }) {
  if (!customerId || !locationId || !sourceRefId) return null;

  const occurredAtIso = occurredAt instanceof Date ? occurredAt.toISOString() : occurredAt ?? new Date().toISOString();

  const { error: insertError } = await supabaseAdmin
    .from('member_location_activity_events')
    .insert({
      customer_id: customerId,
      location_id: locationId,
      source,
      source_ref_id: sourceRefId,
      occurred_at: occurredAtIso,
    });

  if (insertError) {
    // Idempotency: a retried webhook/insert for the same source+source_ref_id
    // never double-counts — silently no-op instead of throwing.
    if (insertError.code === '23505') return null;
    throw insertError;
  }

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('member_location_relationships')
    .select('id, rank, valid_activity_count, first_valid_activity_at')
    .eq('customer_id', customerId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (fetchError) throw fetchError;

  const previousRank = existing?.rank ?? MEMBER_LOCATION_RANK.NEW;
  const nextCount = (existing?.valid_activity_count ?? 0) + 1;
  const firstValidActivityAt = existing?.first_valid_activity_at ?? occurredAtIso;
  const newRank = computeRank({
    valid_activity_count: nextCount,
    first_valid_activity_at: firstValidActivityAt,
    last_valid_activity_at: occurredAtIso,
  });

  const now = new Date().toISOString();
  const upsertPayload = {
    customer_id: customerId,
    location_id: locationId,
    valid_activity_count: nextCount,
    first_valid_activity_at: firstValidActivityAt,
    last_valid_activity_at: occurredAtIso,
    rank: newRank,
    updated_at: now,
  };
  if (newRank !== previousRank) upsertPayload.rank_updated_at = now;

  const { data: relationship, error: upsertError } = await supabaseAdmin
    .from('member_location_relationships')
    .upsert(upsertPayload, { onConflict: 'customer_id,location_id' })
    .select()
    .single();
  if (upsertError) throw upsertError;

  if (newRank !== previousRank) {
    const { error: historyError } = await supabaseAdmin
      .from('member_location_rank_history')
      .insert({
        relationship_id: relationship.id,
        customer_id: customerId,
        location_id: locationId,
        previous_rank: previousRank,
        new_rank: newRank,
        changed_by: 'system',
      });
    // A missed history row is a cosmetic gap, not worth failing the ingest
    // that already committed the rank change — log and move on.
    if (historyError) console.error('[engagement] rank history insert error (silent):', historyError.message);
  }

  return relationship;
}

// ── Admin manual rank correction (§5) ───────────────────────────────────

export async function setRelationshipRankManually(relationshipId, { rank, reason, adminId, adminEmail }) {
  if (!Object.values(MEMBER_LOCATION_RANK).includes(rank)) {
    throw serviceError('invalid_rank', `rank must be one of: ${Object.values(MEMBER_LOCATION_RANK).join(', ')}`, 400);
  }
  if (!reason?.trim()) {
    throw serviceError('reason_required', 'A reason is required for a manual rank change', 400);
  }

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('member_location_relationships')
    .select('id, customer_id, location_id, rank')
    .eq('id', relationshipId)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!existing) return null;

  if (existing.rank === rank) {
    throw serviceError('no_change', 'This relationship already has that rank', 409);
  }

  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await supabaseAdmin
    .from('member_location_relationships')
    .update({ rank, rank_updated_at: now, updated_at: now })
    .eq('id', relationshipId)
    .select()
    .single();
  if (updateError) throw updateError;

  const { error: historyError } = await supabaseAdmin
    .from('member_location_rank_history')
    .insert({
      relationship_id: relationshipId,
      customer_id: existing.customer_id,
      location_id: existing.location_id,
      previous_rank: existing.rank,
      new_rank: rank,
      changed_by: 'admin',
      admin_id: adminId ?? null,
      admin_email: adminEmail ?? null,
      reason: reason.trim(),
    });
  if (historyError) throw historyError;

  return updated;
}
