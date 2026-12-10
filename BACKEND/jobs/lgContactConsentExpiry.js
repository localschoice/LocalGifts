/**
 * jobs/lgContactConsentExpiry.js
 *
 * Haarlem pilot Q04: an active email permission with no activity for 24 months, and a pending one whose verification link ran out,
 * becomes 'expired' (services/lg.contactConsent.service.js:expireContactConsents). Idempotent: overlapping runs expire each row once
 * and log one 'expired' event. Not scheduled yet: wire it into jobs/index.js / routes/cron.js once the pilot is approved for it.
 */
import { expireContactConsents } from '../services/lg.contactConsent.service.js';

export async function expireInactiveContactConsents(now = new Date()) {
  const result = await expireContactConsents(now);
  if (result.unavailable) {
    console.log('[lgContactConsentExpiry] Contact permissions not available yet (migration 268)');
    return result;
  }
  console.log(`[lgContactConsentExpiry] Expired ${result.expired} contact permission(s)`);
  return result;
}
