/**
 * services/redeemPin.service.js
 *
 * Redeem PIN System (Phase 2, TASK 6) — generation/rotation (Owner-only)
 * and verification (issues the short-lived session token) for a
 * location-scoped numeric PIN. See db/migrations/124_redeem_pins.sql for
 * the schema and design rationale (one active PIN per location, bcrypt
 * hashing).
 *
 * This is a self-issued JWT, deliberately NOT a Supabase Auth session —
 * see middleware/requireRedeemPinAuth.js's doc comment for the full
 * reasoning, mirroring services/admin.service.js:signAdminToken's pattern.
 */

import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { checkRateLimit, recordFailure, recordSuccess } from './rateLimit.service.js';

const SALT_ROUNDS = 10; // matches admin_users.password_hash's existing bcrypt cost
const PIN_LENGTH = 6;   // 6 digits = 1,000,000 combinations — short enough for staff to enter quickly on a shared terminal, long enough that the rate-limit schedule (rateLimit.service.js) makes exhaustive brute-forcing impractical

/**
 * 10 hours — comfortably covers a single work shift with buffer for a
 * shift that runs long or hands over, short enough that a lost/leaked
 * session token naturally stops working the same day. Mirrors
 * admin.service.js:signAdminToken's 8h for the same class of self-issued
 * session (a bit longer here since this token is meant to live on a
 * shared physical terminal for an entire shift, not a single admin's own
 * browser session).
 */
const REDEEM_PIN_TOKEN_TTL = '10h';

function generateNumericPin() {
  // crypto.randomInt is cryptographically secure and avoids the modulo
  // bias Math.random()-based approaches have — appropriate here even
  // though it's "only" a 6-digit PIN, since it's a real access credential.
  let pin = '';
  for (let i = 0; i < PIN_LENGTH; i++) pin += crypto.randomInt(0, 10).toString();
  return pin;
}

// Precomputed once at module load — used to keep verifyPin's timing
// constant regardless of whether a real PIN exists for the location (see
// verifyPin below). The value itself is never used to protect anything
// real, so it doesn't need to be secret.
const DUMMY_HASH = bcrypt.hashSync('no-pin-configured-for-this-location', SALT_ROUNDS);

/**
 * Owner-only. Generates a brand-new PIN (or replaces the existing one —
 * upsert on location_id, see the migration's "one active PIN" design) and
 * returns the PLAINTEXT pin exactly once. Only the bcrypt hash is
 * persisted; there is no way to retrieve the plaintext again after this
 * call returns — same one-time-reveal posture as most PIN/API-key systems.
 *
 * @param {string} locationId
 * @param {string} createdByProfileId - the Owner's profiles.id
 * @param {{ partnerId: string, actorId: string, actorType: string }} actor - Audit Logging (Task 4)
 * @returns {Promise<{ pin: string, rotated_at: string }>}
 */
export async function rotatePin(locationId, createdByProfileId, actor) {
  const pin = generateNumericPin();
  const pinHash = await bcrypt.hash(pin, SALT_ROUNDS);
  const now = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from('redeem_pins')
    .upsert(
      { location_id: locationId, pin_hash: pinHash, created_by: createdByProfileId, rotated_at: now },
      { onConflict: 'location_id' }
    )
    .select('id, rotated_at')
    .single();
  if (error) throw error;

  await logAuditEvent({
    partnerId: actor.partnerId,
    entityType: ENTITY_TYPE.REDEEM_PIN,
    entityId: data.id,
    action: AUDIT_ACTION.REDEEM_PIN_ROTATED,
    actorId: actor.actorId,
    actorType: actor.actorType,
    metadata: { location_id: locationId },
  });

  return { pin, rotated_at: data.rotated_at };
}

/**
 * Owner-only. Metadata only — never the plaintext, never even the hash.
 * @returns {Promise<{ rotated_at: string, created_at: string }|null>} null if never generated
 */
export async function getPinMetadata(locationId) {
  const { data, error } = await supabaseAdmin
    .from('redeem_pins')
    .select('rotated_at, created_at')
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Verifies a PIN against a location, rate-limited, no near-miss leakage.
 * On success, issues the short-lived Redeem PIN session JWT.
 *
 * @returns {Promise<
 *   | { outcome: 'success', token: string }
 *   | { outcome: 'invalid', retryAfterSeconds: number }
 *   | { outcome: 'rate_limited', retryAfterSeconds: number }
 * >}
 */
export async function verifyPin(locationId, pin) {
  const scope = `redeem_pin:${locationId}`;

  const rateLimit = await checkRateLimit(scope);
  if (rateLimit.locked) {
    return { outcome: 'rate_limited', retryAfterSeconds: rateLimit.retryAfterSeconds };
  }

  const { data: pinRow, error } = await supabaseAdmin
    .from('redeem_pins')
    .select('pin_hash')
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;

  // Constant-time-ish regardless of whether this location even has a PIN
  // configured — always run bcrypt.compare against SOMETHING (a real hash,
  // or the precomputed dummy) rather than short-circuiting when pinRow is
  // null. Short-circuiting would make "no PIN configured" respond
  // measurably faster than "wrong PIN" (bcrypt.compare is deliberately
  // slow, ~100ms), which is exactly the kind of near-miss/configuration
  // signal rule 73 says must not leak.
  const matches = await bcrypt.compare(pin, pinRow?.pin_hash ?? DUMMY_HASH);

  if (!pinRow || !matches) {
    const { retryAfterSeconds } = await recordFailure(scope);
    return { outcome: 'invalid', retryAfterSeconds };
  }

  await recordSuccess(scope);

  const token = jwt.sign({ locationId, role: 'redeem_pin' }, process.env.JWT_SECRET, { expiresIn: REDEEM_PIN_TOKEN_TTL });
  return { outcome: 'success', token };
}
