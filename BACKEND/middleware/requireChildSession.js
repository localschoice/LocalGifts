/**
 * LocalGifts for Kids, phase 2 (migration 273): guards for the family and child-mode endpoints.
 *
 * requireChildProfilesOn  404 { error: 'child_profiles_off' } unless Kids is on AND env KIDS_CHILD_PROFILES_ENABLED=1. Also marks every
 *                         response Cache-Control: no-store (child and family data must never sit in a shared or browser cache).
 * requireChildSession     the X-LG-Child-Session header token (see services/kids.childSession.service.js for the security model).
 *                         401 child_session_invalid (missing, unknown, revoked, child deleted) / child_session_expired. On success
 *                         sets req.childSession = { session, child }. It never reads or accepts an adult credential.
 */
import {
  CHILD_SESSION_HEADER, ChildProfilesUnavailable, childProfilesEnabled, verifyChildToken,
} from '../services/kids.childSession.service.js';

export async function requireChildProfilesOn(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    if (!(await childProfilesEnabled())) return res.status(404).json({ error: 'child_profiles_off' });
    return next();
  } catch (err) {
    console.error('[kids.family] switch check failed:', err.message);
    return res.status(404).json({ error: 'child_profiles_off' });
  }
}

export async function requireChildSession(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const result = await verifyChildToken(req.headers[CHILD_SESSION_HEADER]);
    if (result.error) return res.status(401).json({ error: result.error });
    req.childSession = result;
    return next();
  } catch (err) {
    if (err instanceof ChildProfilesUnavailable) return res.status(404).json({ error: 'child_profiles_off' });
    console.error('[kids.child] session check failed:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
