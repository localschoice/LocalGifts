/**
 * LocalGifts for Kids, phase 2: the child-mode switch, child sessions and protected-action intents (migration 273).
 *
 * Security model (contract "Kids phase 2", decided with the owner):
 *   - Child profiles only work when Kids is on (site_settings 'kids'.enabled) AND env KIDS_CHILD_PROFILES_ENABLED=1. Default OFF: the
 *     client arranges a privacy review before child profiles are activated. Off = every family / child endpoint answers 404
 *     child_profiles_off, and so does a database without migration 273.
 *   - Entering child mode: a signed-in adult asks for a child session. The server returns an opaque token (32 random bytes,
 *     base64url) exactly once and stores only its SHA-256 hash, with a 12 hour expiry. The frontend then signs the adult out of
 *     Supabase locally, so the device holds no adult credential while in child mode.
 *   - Child requests carry the token in the X-LG-Child-Session header. It grants only /api/lg/kids/child/* (plus the public
 *     catalogue, which needs no credential). It is never accepted by requireCustomerAuth.
 *   - Leaving child mode or any protected action goes through the parent gate: a full adult sign-in (a PIN is not equal to full
 *     authentication, and the device holds no adult session to unlock). Before the gate the child side stores a return intent
 *     (15 minutes, single use). After sign-in the adult resolves it: the server checks the child belongs to this adult, marks the
 *     intent used, revokes the child session and returns a path it builds from the action itself, never a client-supplied URL.
 *   - Rate limits are counted on the rows themselves, so they hold across serverless instances: 10 child sessions per adult per
 *     hour, 30 intents per child session per hour.
 */
import { createHash, randomBytes } from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getKidsSettings, kidsOpenFor } from './kids.service.js';

export const CHILD_SESSION_HEADER = 'x-lg-child-session';
export const CHILD_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const CHILD_INTENT_TTL_MS = 15 * 60 * 1000;
export const CHILD_SESSION_RATE = { max: 10, windowMs: 60 * 60 * 1000 };
export const CHILD_INTENT_RATE = { max: 30, windowMs: 60 * 60 * 1000 };
export const CHILD_INTENT_ACTIONS = ['exit', 'checkout_draft', 'use_gift', 'manage_wishes', 'switch_profile', 'external_link'];

/** Thrown when migration 273 is not applied yet; controllers answer 404 child_profiles_off. */
export class ChildProfilesUnavailable extends Error {
  constructor() { super('child_profiles_off'); this.code = 'child_profiles_off'; }
}

export const missingSchema = (error) => !!error && (['42P01', '42703', 'PGRST205', 'PGRST204'].includes(error.code)
  || /does not exist|schema cache/i.test(error.message ?? ''));

/** Throws ChildProfilesUnavailable for a missing table / column, rethrows anything else, returns the data otherwise. */
export function check({ data, error }) {
  if (error) {
    if (missingSchema(error)) throw new ChildProfilesUnavailable();
    throw error;
  }
  return data;
}

export function childProfilesEnvOn() {
  return ['1', 'true'].includes(String(process.env.KIDS_CHILD_PROFILES_ENABLED ?? '').trim().toLowerCase());
}

/** Kids on + env flag on. Does not touch the child tables. */
export async function childProfilesEnabled() {
  if (!childProfilesEnvOn()) return false;
  const settings = await getKidsSettings();
  return kidsOpenFor(settings);
}

/** For GET /api/lg/kids/status: also false while migration 273 is missing, so the frontend never shows a dead My family. */
export async function childProfilesAvailable() {
  try {
    if (!(await childProfilesEnabled())) return false;
    const { error } = await supabaseAdmin.from('lg_child_profiles').select('id', { count: 'exact', head: true }).limit(1);
    if (error) {
      if (!missingSchema(error)) console.error('[kids.childSession] availability check failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[kids.childSession] availability check failed:', err.message);
    return false;
  }
}

export const hashChildToken = (token) => createHash('sha256').update(String(token), 'utf8').digest('hex');
export const newChildToken = () => randomBytes(32).toString('base64url');
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

async function countSince(table, column, value, windowMs) {
  const since = new Date(Date.now() - windowMs).toISOString();
  const res = await supabaseAdmin.from(table).select('id', { count: 'exact', head: true }).eq(column, value).gte('created_at', since);
  if (res.error) check(res);
  return res.count ?? 0;
}

/**
 * Issues a child session for a child profile the caller has already confirmed belongs to `parentUserId`.
 * @returns {{ token, expires_at } | { error, status }}
 */
export async function issueChildSession(parentUserId, childId) {
  const recent = await countSince('lg_child_sessions', 'parent_user_id', parentUserId, CHILD_SESSION_RATE.windowMs);
  if (recent >= CHILD_SESSION_RATE.max) return { error: 'rate_limited', status: 429 };
  const token = newChildToken();
  const expiresAt = new Date(Date.now() + CHILD_SESSION_TTL_MS).toISOString();
  check(await supabaseAdmin.from('lg_child_sessions').insert({
    parent_user_id: parentUserId, child_id: childId, token_hash: hashChildToken(token), expires_at: expiresAt,
  }));
  return { token, expires_at: expiresAt };
}

/**
 * Resolves a raw header token to its live session + child profile.
 * @returns {{ session, child } | { error: 'child_session_invalid'|'child_session_expired' }}
 */
export async function verifyChildToken(token) {
  if (!token || !TOKEN_RE.test(String(token))) return { error: 'child_session_invalid' };
  const session = check(await supabaseAdmin.from('lg_child_sessions')
    .select('id, parent_user_id, child_id, expires_at, revoked_at').eq('token_hash', hashChildToken(token)).maybeSingle());
  if (!session || session.revoked_at) return { error: 'child_session_invalid' };
  if (new Date(session.expires_at).getTime() <= Date.now()) return { error: 'child_session_expired' };
  const child = check(await supabaseAdmin.from('lg_child_profiles')
    .select('id, parent_user_id, nickname, avatar_key, age_band, birthday_day, birthday_month, interests, deleted_at')
    .eq('id', session.child_id).maybeSingle());
  if (!child || child.deleted_at || child.parent_user_id !== session.parent_user_id) return { error: 'child_session_invalid' };
  return { session, child };
}

export async function revokeChildSession(sessionId) {
  check(await supabaseAdmin.from('lg_child_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', sessionId).is('revoked_at', null));
}

export async function revokeSessionsForChild(childId) {
  check(await supabaseAdmin.from('lg_child_sessions').update({ revoked_at: new Date().toISOString() }).eq('child_id', childId).is('revoked_at', null));
}

/**
 * Child side: store a return intent before the parent gate. `objectId` is checked against the child's own data:
 * checkout_draft = one of this child's drafts, use_gift = a Gift assigned to this child. Other actions keep no object.
 * @returns {{ intent_id, expires_at } | { error, status }}
 */
export async function createChildIntent({ session, child }, { action, object_id: objectId } = {}) {
  if (!CHILD_INTENT_ACTIONS.includes(action)) return { error: 'invalid_action', status: 400 };
  let object = null;
  if (action === 'checkout_draft' || action === 'use_gift') {
    if (!UUID_RE.test(objectId ?? '')) return { error: 'invalid_object', status: 400 };
    const found = action === 'checkout_draft'
      ? check(await supabaseAdmin.from('lg_child_drafts').select('id').eq('id', objectId).eq('child_id', child.id).maybeSingle())
      : check(await supabaseAdmin.from('lg_child_gift_assignments').select('gift_instance_id').eq('gift_instance_id', objectId).eq('child_id', child.id).maybeSingle());
    if (!found) return { error: 'not_found', status: 404 };
    object = objectId;
  }
  const recent = await countSince('lg_child_intents', 'child_session_id', session.id, CHILD_INTENT_RATE.windowMs);
  if (recent >= CHILD_INTENT_RATE.max) return { error: 'rate_limited', status: 429 };
  const expiresAt = new Date(Date.now() + CHILD_INTENT_TTL_MS).toISOString();
  const row = check(await supabaseAdmin.from('lg_child_intents')
    .insert({ child_session_id: session.id, action, object_id: object, expires_at: expiresAt }).select('id, expires_at').single());
  return { intent_id: row.id, expires_at: row.expires_at ?? expiresAt };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Owns this Gift instance the way GET /api/lg/me/gifts counts it (lg.customer.service.js ownershipOrFilter): self-bought or received. */
export function adultOwnsInstance(instance, parentUserId) {
  if (!instance || !parentUserId) return false;
  return instance.recipient_profile_id === parentUserId || (instance.is_gift === false && instance.buyer_profile_id === parentUserId);
}

/**
 * Adult side: resolve a return intent after a full sign-in. Order of checks: unknown -> 404, another adult's child -> 403
 * not_your_child, already used -> 409 intent_used, expired -> 410 intent_expired. On success: intent marked used (atomically, so a
 * replay loses), child session revoked, and a path built here from the action.
 * @returns {{ path } | { error, status }}
 */
export async function resolveChildIntent(parentUserId, intentId) {
  if (!UUID_RE.test(intentId ?? '')) return { error: 'not_found', status: 404 };
  const intent = check(await supabaseAdmin.from('lg_child_intents')
    .select('id, child_session_id, action, object_id, expires_at, used_at').eq('id', intentId).maybeSingle());
  if (!intent) return { error: 'not_found', status: 404 };
  const session = check(await supabaseAdmin.from('lg_child_sessions')
    .select('id, parent_user_id, child_id').eq('id', intent.child_session_id).maybeSingle());
  if (!session) return { error: 'not_found', status: 404 };
  const child = check(await supabaseAdmin.from('lg_child_profiles').select('id, parent_user_id, deleted_at').eq('id', session.child_id).maybeSingle());
  if (!child || session.parent_user_id !== parentUserId || child.parent_user_id !== parentUserId) return { error: 'not_your_child', status: 403 };
  if (intent.used_at) return { error: 'intent_used', status: 409 };
  if (new Date(intent.expires_at).getTime() <= Date.now()) return { error: 'intent_expired', status: 410 };

  const claimed = check(await supabaseAdmin.from('lg_child_intents')
    .update({ used_at: new Date().toISOString() }).eq('id', intent.id).is('used_at', null).select('id'));
  if (!claimed?.length) return { error: 'intent_used', status: 409 };
  await revokeChildSession(session.id);

  const family = '/profile/family';
  if (child.deleted_at) return { path: family };
  switch (intent.action) {
    case 'checkout_draft': {
      const draft = check(await supabaseAdmin.from('lg_child_drafts').select('id, gift_id').eq('id', intent.object_id).eq('child_id', child.id).maybeSingle());
      if (!draft?.gift_id) return { path: `${family}/${child.id}` };
      check(await supabaseAdmin.from('lg_child_drafts').update({ status: 'handed_to_adult' }).eq('id', draft.id));
      return { path: `/gift/${draft.gift_id}` };
    }
    case 'use_gift': {
      const assigned = check(await supabaseAdmin.from('lg_child_gift_assignments').select('gift_instance_id')
        .eq('gift_instance_id', intent.object_id).eq('child_id', child.id).maybeSingle());
      if (!assigned) return { path: `${family}/${child.id}` };
      const inst = check(await supabaseAdmin.from('gift_instances').select('id, is_gift, buyer_profile_id, recipient_profile_id').eq('id', intent.object_id).maybeSingle());
      return { path: adultOwnsInstance(inst, parentUserId) ? `/my-gifts/${intent.object_id}` : `${family}/${child.id}` };
    }
    case 'manage_wishes': return { path: `${family}/${child.id}` };
    default: return { path: family }; // exit, switch_profile, external_link
  }
}
