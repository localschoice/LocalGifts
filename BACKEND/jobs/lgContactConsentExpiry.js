/**
 * jobs/lgContactConsentExpiry.js
 *
 * Haarlem pilot Q04: an active email permission with no activity for 24 months, and a pending one whose verification link ran out,
 * becomes 'expired' (services/lg.contactConsent.service.js:expireContactConsents). Idempotent: overlapping runs expire each row once
 * and log one 'expired' event. Runs daily at 03:45 UTC (vercel.json cron /api/cron/lg-contact-consent-expiry, and jobs/index.js).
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
