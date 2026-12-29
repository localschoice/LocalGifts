/**
 * jobs/index.js
 *
 * Registers and starts all cron jobs.
 * Import this once from bin/www after the server starts.
 */

import cron from 'node-cron';
import { expirePendingClaims } from './expireClaims.js';
import { notifyExpiringPasses } from './expiringPasses.js';
import { notifyMatchingCustomers } from './matchingNotifications.js';
import { recomputeEngagement } from './recomputeEngagement.js';
import { deliverScheduledGifts } from './lgScheduledDelivery.js';
import { reconcileStaleRefunds } from '../services/lg.refund.service.js';
import { sendLgWeeklySummaries } from './lgWeeklySummary.js';
import { sendUnopenedGiftReminders } from './lgUnopenedReminder.js';
import { sendBusinessUpdateDigests } from './lgBusinessUpdateDigest.js';
import { runSelectedPartnerEmails } from '../services/selectedPartnerEmails.service.js';
import { ensureMissingRenewals } from '../services/lg.subscriptionRenewal.service.js';
import { sendCalendarReminders } from './lgCalendarReminders.js';
import { sendReviewInvites } from './lgReviewInvites.js';
import { sendCalendarDateGapsNotice } from './lgCalendarDateGapsNotice.js';
import { purgeRsvpResponses } from './lgRsvpRetention.js';
import { sendSelectedNotifications, eraseSelectedContacts } from './lgSelectedNotifications.js';
import { expireInactiveContactConsents } from './lgContactConsentExpiry.js';

export function startJobs() {
  // Run every hour — expire claims pending for more than 60 minutes
  cron.schedule('0 * * * *', () => {
    console.log('[jobs] Running hourly claim expiry...');
    expirePendingClaims().catch((err) =>
      console.error('[jobs] expirePendingClaims error:', err)
    );
  });

  console.log('[jobs] Scheduled: claim expiry every 60 minutes');

  // Run daily at 09:00 — notify customers whose pass expires within 3 days
  cron.schedule('0 9 * * *', () => {
    console.log('[jobs] Running daily pass-expiry notification sweep...');
    notifyExpiringPasses().catch((err) =>
      console.error('[jobs] notifyExpiringPasses error:', err)
    );
  });

  console.log('[jobs] Scheduled: pass-expiry notifications daily at 09:00');

  // Run daily at 08:00 — match preferences/follows against new & expiring
  // Benefits/Locations, one combined email per customer.
  cron.schedule('0 8 * * *', () => {
    console.log('[jobs] Running daily matching-notifications sweep...');
    notifyMatchingCustomers().catch((err) =>
      console.error('[jobs] notifyMatchingCustomers error:', err)
    );
  });

  console.log('[jobs] Scheduled: matching notifications daily at 08:00');

  // Run daily at 03:00 (low-traffic window) — recompute Member x Location
  // Engagement (Low/Mid/High). Bidirectional, so it can't be computed only
  // on new activity — see jobs/recomputeEngagement.js.
  cron.schedule('0 3 * * *', () => {
    console.log('[jobs] Running nightly engagement recompute...');
    recomputeEngagement().catch((err) =>
      console.error('[jobs] recomputeEngagement error:', err)
    );
  });

  console.log('[jobs] Scheduled: engagement recompute daily at 03:00');

  // Run every 5 minutes — deliver Localgifts scheduled for "Schedule Delivery"
  // whose delivery time has arrived (brief §6).
  cron.schedule('*/5 * * * *', () => {
    console.log('[jobs] Running Localgifts scheduled-delivery sweep...');
    deliverScheduledGifts().catch((err) =>
      console.error('[jobs] deliverScheduledGifts error:', err)
    );
    reconcileStaleRefunds().catch((err) =>
      console.error('[jobs] reconcileStaleRefunds error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts scheduled delivery every 5 minutes');

  // Run every Monday at 08:00 UTC — Localgifts weekly merchant digest
  // (Phase 3, TASK 9). Schedule choice: every cron time in this file is a
  // bare UTC time (no timezone conversion anywhere in this codebase —
  // Vercel Cron itself always runs in UTC, see vercel.json), so this
  // follows that same convention rather than introducing a new one. 08:00
  // matches the existing daily customer-facing digest's own slot
  // (notifyMatchingCustomers, also 08:00) rather than the noisier
  // 03:00/04:00 windows (engagement recompute, LG scheduled delivery in
  // prod). Monday morning gives a business owner a "look back at last
  // week" moment right as the new week starts — the spec doesn't specify
  // a day/time, so this is a judgment call, not a given.
  cron.schedule('0 8 * * 1', () => {
    console.log('[jobs] Running weekly Localgifts merchant digest sweep...');
    sendLgWeeklySummaries().catch((err) =>
      console.error('[jobs] sendLgWeeklySummaries error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts weekly summary every Monday at 08:00 UTC');

  // Run daily at 10:00 UTC — review-doc item 5 ("Modern Email Templates")
  // E13 "Unopened Reminder". 10:00 picked to land after the 09:00 pass-
  // expiry sweep, in the same "daily morning notification" window as the
  // other daily digests above rather than a noisier overnight slot.
  cron.schedule('0 10 * * *', () => {
    console.log('[jobs] Running daily unopened-gift reminder sweep...');
    sendUnopenedGiftReminders().catch((err) =>
      console.error('[jobs] sendUnopenedGiftReminders error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts unopened-gift reminders daily at 10:00 UTC');

  // Run daily at 11:00 UTC — A2: the review invitation, a while after a
  // verified full redemption. Same time as the Vercel cron (vercel.json).
  cron.schedule('0 11 * * *', () => {
    console.log('[jobs] Running daily review-invite sweep...');
    sendReviewInvites().catch((err) =>
      console.error('[jobs] sendReviewInvites error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts review invites daily at 11:00 UTC');

  // Daily 03:30 UTC (same as the Vercel cron): RSVP responses past their retention are deleted (client 28 Dec 2026).
  cron.schedule('30 3 * * *', () => {
    purgeRsvpResponses().catch((err) => console.error('[jobs] purgeRsvpResponses error:', err));
  });

  // Every 5 minutes (same as the Vercel cron): Partnerteam notices for new Selected · Haarlem 30 replies.
  cron.schedule('*/5 * * * *', () => {
    sendSelectedNotifications().catch((err) => console.error('[jobs] sendSelectedNotifications error:', err));
  });

  // Daily 03:50 UTC (same as the Vercel cron): Selected prospect contact details past 90 days without contact are erased.
  cron.schedule('50 3 * * *', () => {
    eraseSelectedContacts().catch((err) => console.error('[jobs] eraseSelectedContacts error:', err));
  });

  // Daily 03:45 UTC (same as the Vercel cron): Voor jou email permissions that lapsed expire.
  cron.schedule('45 3 * * *', () => {
    expireInactiveContactConsents().catch((err) => console.error('[jobs] expireInactiveContactConsents error:', err));
  });

  // Run every 5 minutes — review-doc item 5 E16 "Business Update". Runs
  // often because the real pacing control is the 10-minute debounce window
  // inside businessUpdateQueue.service.js itself (getDuePartnerIds), not
  // this interval — a business should hear about a correction shortly
  // after the admin's editing session actually goes quiet, not wait for a
  // slow daily sweep.
  cron.schedule('*/5 * * * *', () => {
    console.log('[jobs] Running business-update digest sweep...');
    sendBusinessUpdateDigests().catch((err) =>
      console.error('[jobs] sendBusinessUpdateDigests error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts business-update digests every 5 minutes');

  // Selected Partners (15 Dec 2026): payment reminders + retry of failed offer emails (same 5-minute trigger in production).
  cron.schedule('*/5 * * * *', () => {
    runSelectedPartnerEmails().catch((err) => console.error('[jobs] runSelectedPartnerEmails error:', err));
    ensureMissingRenewals().catch((err) => console.error('[jobs] ensureMissingRenewals error:', err));
  });

  // Run daily at 09:30 UTC — review-doc item 7 ("Gift Calendar") reminders.
  // Just after the existing 09:00 pass-expiry sweep, same "daily morning
  // notification" window as this file's other daily digests.
  cron.schedule('30 9 * * *', () => {
    console.log('[jobs] Running daily gift-calendar reminder sweep...');
    sendCalendarReminders().catch((err) =>
      console.error('[jobs] sendCalendarReminders error:', err)
    );
  });

  console.log('[jobs] Scheduled: Localgifts calendar reminders daily at 09:30 UTC');

  // Run daily at 07:00 UTC - LG.pdf point 4 (30 Nov 2026): email Admin when yearly Gift Calendar dates are missing. Same time as the
  // Vercel cron (vercel.json); the job itself sends at most one email a day.
  cron.schedule('0 7 * * *', () => {
    console.log('[jobs] Running Gift Calendar date-gaps check...');
    sendCalendarDateGapsNotice().catch((err) =>
      console.error('[jobs] sendCalendarDateGapsNotice error:', err)
    );
  });

  console.log('[jobs] Scheduled: Gift Calendar date-gaps notice daily at 07:00 UTC');
}
