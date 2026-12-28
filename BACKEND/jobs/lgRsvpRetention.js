/**
 * Daily RSVP retention cleanup (client 28 Dec 2026): deletes invitation responses past their retention — at most 12 months without an
 * event date, 30 days after the event date, 30 days after the organiser cancelled. Rules: services/lg.invites.service.js RSVP_RETENTION.
 */
import { purgeExpiredRsvpResponses } from '../services/lg.invites.service.js';

export async function purgeRsvpResponses() {
  const result = await purgeExpiredRsvpResponses();
  console.log(`[lgRsvpRetention] Deleted ${result.total} response(s) (after event ${result.after_event}, after cancel ${result.after_cancel}, undated ${result.undated})`);
  return result;
}
