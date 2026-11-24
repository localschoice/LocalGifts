/**
 * services/rateLimit.service.js
 *
 * Generic, reusable rate limiting for manual-code/credential verification
 * (Phase 2, TASK 6 — built for Redeem PIN verification, per spec rule 73's
 * posture: "Rate-limit manual code verification per business/session and
 * apply progressive cooldown without revealing whether a near-match
 * exists"). NOT PIN-specific — `scope` is an opaque bucketing key
 * (`redeem_pin:<location_id>` here); a future gift-code verification
 * rate-limiting task can reuse this same table/service with a
 * `gift_code:<location_id>` scope instead of building its own. See
 * db/migrations/124_redeem_pins.sql for the schema.
 *
 * Counter + lockout-deadline design, not an ever-growing attempts log —
 * O(1) per check, bounded row growth (one row per scope, not one per
 * attempt).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const FREE_ATTEMPTS = 3;          // this many wrong attempts cost nothing — avoids punishing a single genuine typo
const BASE_COOLDOWN_SECONDS = 30; // 4th wrong attempt locks for 30s
const MAX_COOLDOWN_SECONDS = 15 * 60; // capped at 15 minutes regardless of how many further attempts

/**
 * Exponential backoff starting after FREE_ATTEMPTS: 30s, 60s, 120s, 240s,
 * 480s, then capped at 900s (15min). Chosen to make sustained brute-forcing
 * of a short numeric PIN impractical (a 6-digit PIN has 1,000,000
 * combinations; even ignoring the cap entirely, this schedule makes an
 * exhaustive attempt take years) while staying forgiving for a genuine
 * fumble-fingered staff member at a counter.
 */
export function computeCooldownSeconds(
  failedCount,
  { freeAttempts = FREE_ATTEMPTS, baseCooldownSeconds = BASE_COOLDOWN_SECONDS, maxCooldownSeconds = MAX_COOLDOWN_SECONDS } = {}
) {
  if (failedCount <= freeAttempts) return 0;
  const exponent = failedCount - freeAttempts;
  return Math.min(baseCooldownSeconds * 2 ** (exponent - 1), maxCooldownSeconds);
}

/**
 * @returns {Promise<{ locked: boolean, retryAfterSeconds: number }>}
 */
export async function checkRateLimit(scope) {
  const { data, error } = await supabaseAdmin
    .from('verification_rate_limits')
    .select('locked_until')
    .eq('scope', scope)
    .maybeSingle();
  if (error) throw error;

  if (data?.locked_until && new Date(data.locked_until) > new Date()) {
    const retryAfterSeconds = Math.ceil((new Date(data.locked_until).getTime() - Date.now()) / 1000);
    return { locked: true, retryAfterSeconds };
  }
  return { locked: false, retryAfterSeconds: 0 };
}

/**
 * Records a failed attempt and (re)computes the cooldown. Never reveals
 * *why* an attempt failed (near-miss, no credential configured at all,
 * etc.) — callers should only ever surface a generic "invalid" message
 * plus this function's retryAfterSeconds, nothing more specific.
 *
 * @returns {Promise<{ failedCount: number, retryAfterSeconds: number }>}
 */
export async function recordFailure(scope, cooldownOptions) {
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('verification_rate_limits')
    .select('failed_count')
    .eq('scope', scope)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  const failedCount = (existing?.failed_count ?? 0) + 1;
  const cooldownSeconds = computeCooldownSeconds(failedCount, cooldownOptions);
  const now = new Date();
  const lockedUntil = cooldownSeconds > 0 ? new Date(now.getTime() + cooldownSeconds * 1000).toISOString() : null;

  const { error: upsertErr } = await supabaseAdmin
    .from('verification_rate_limits')
    .upsert(
      { scope, failed_count: failedCount, locked_until: lockedUntil, last_attempt_at: now.toISOString(), updated_at: now.toISOString() },
      { onConflict: 'scope' }
    );
  if (upsertErr) throw upsertErr;

  return { failedCount, retryAfterSeconds: cooldownSeconds };
}

/**
 * Clears the failure count on a successful verification.
 */
export async function recordSuccess(scope) {
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from('verification_rate_limits')
    .upsert(
      { scope, failed_count: 0, locked_until: null, last_attempt_at: now, updated_at: now },
      { onConflict: 'scope' }
    );
  if (error) throw error;
}
