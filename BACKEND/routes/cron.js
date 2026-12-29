/**
 * routes/cron.js
 *
 * Vercel serverless has no long-lived process, so the node-cron schedules in
 * jobs/index.js (used by local dev via bin/www) can't run there. These
 * routes are the serverless equivalent: each one runs a single job function
 * once and is invoked on a schedule by Vercel Cron Jobs (see ../vercel.json).
 * Gated by requireCronSecret — only Vercel's cron invoker (or a caller with
 * CRON_SECRET) can hit them.
 *
 * Exception to "invoked by Vercel": lg-scheduled-delivery must run every 5 minutes, which Vercel's free plan
 * does not allow (daily only). In production a Supabase pg_cron + pg_net job calls it with the same
 * `Authorization: Bearer $CRON_SECRET` header (scripts/supabase-cron-scheduled-delivery.sql); the daily Vercel
 * entry is kept as a harmless backup (each gift is claimed once).
 */
import { Router } from "express";
import { requireCronSecret } from "../middleware/requireCronSecret.js";
import { expirePendingClaims } from "../jobs/expireClaims.js";
import { notifyExpiringPasses } from "../jobs/expiringPasses.js";
import { notifyMatchingCustomers } from "../jobs/matchingNotifications.js";
import { recomputeEngagement } from "../jobs/recomputeEngagement.js";
import { deliverScheduledGifts } from "../jobs/lgScheduledDelivery.js";
import { reconcileStaleRefunds } from "../services/lg.refund.service.js";
import { sendLgWeeklySummaries } from "../jobs/lgWeeklySummary.js";
import { sendReviewInvites } from "../jobs/lgReviewInvites.js";
import { sendCalendarDateGapsNotice } from "../jobs/lgCalendarDateGapsNotice.js";
import { sendUnopenedGiftReminders } from "../jobs/lgUnopenedReminder.js";
import { sendBusinessUpdateDigests } from "../jobs/lgBusinessUpdateDigest.js";
import { sendCalendarReminders } from "../jobs/lgCalendarReminders.js";
import { runSelectedPartnerEmails } from "../services/selectedPartnerEmails.service.js";
import { ensureMissingRenewals } from "../services/lg.subscriptionRenewal.service.js";
import { purgeRsvpResponses } from '../jobs/lgRsvpRetention.js';
import { sendSelectedNotifications, eraseSelectedContacts } from "../jobs/lgSelectedNotifications.js";
import { expireInactiveContactConsents } from '../jobs/lgContactConsentExpiry.js';

const router = Router();

function runJob(name, fn) {
  return async (req, res) => {
    try {
      const result = await fn();
      res.json({ status: "ok", job: name, result: result ?? null });
    } catch (err) {
      console.error(`[cron] ${name} error:`, err);
      res.status(500).json({ status: "error", job: name, message: err.message });
    }
  };
}

router.get("/claim-expiry", requireCronSecret, runJob("claim-expiry", expirePendingClaims));
router.get("/pass-expiry", requireCronSecret, runJob("pass-expiry", notifyExpiringPasses));
router.get("/matching-notifications", requireCronSecret, runJob("matching-notifications", notifyMatchingCustomers));
router.get("/engagement-recompute", requireCronSecret, runJob("engagement-recompute", recomputeEngagement));
// The five-minute trigger also reconciles refunds whose Mollie status is still unknown (Refund & Resend spec, 26 Nov 2026).
router.get("/lg-scheduled-delivery", requireCronSecret, runJob("lg-scheduled-delivery", async () => ({
  ...(await deliverScheduledGifts()),
  refunds: await reconcileStaleRefunds().catch((err) => ({ error: err.message })),
  // E16 business-update digests ride on the most frequent trigger (debounced inside the job itself).
  businessDigests: await sendBusinessUpdateDigests().catch((err) => ({ error: err.message })),
  // Selected Partners (15 Dec 2026): payment reminders after approval + retry of failed offer emails.
  selectedPartners: await runSelectedPartnerEmails().catch((err) => ({ error: err.message })),
  // Yearly renewals that could not be set up at payment / Go Live are retried (at most once an hour each).
  renewals: await ensureMissingRenewals().catch((err) => ({ error: err.message })),
})));
// These three only ran in-process (jobs/index.js), so on Vercel they never ran (found 30 Nov 2026).
router.get("/lg-unopened-reminders", requireCronSecret, runJob("lg-unopened-reminders", sendUnopenedGiftReminders));
router.get("/lg-business-update-digests", requireCronSecret, runJob("lg-business-update-digests", sendBusinessUpdateDigests));
router.get("/lg-calendar-reminders", requireCronSecret, runJob("lg-calendar-reminders", sendCalendarReminders));
router.get("/lg-weekly-summary", requireCronSecret, runJob("lg-weekly-summary", sendLgWeeklySummaries));
router.get("/lg-review-invites", requireCronSecret, runJob("lg-review-invites", sendReviewInvites));
// RSVP retention (28 Dec 2026): invitation responses deleted after their retention period, daily.
router.get("/lg-rsvp-retention", requireCronSecret, runJob("lg-rsvp-retention", purgeRsvpResponses));
// Voor jou Q04: email permissions inactive 24 months / unverified past their link expire, daily.
router.get("/lg-contact-consent-expiry", requireCronSecret, runJob("lg-contact-consent-expiry", () => expireInactiveContactConsents()));
// LG.pdf point 4 (30 Nov 2026): Admin email when yearly Gift Calendar dates are missing (changed list, or weekly reminder).
// Selected · Haarlem 30 (28 Dec 2026): Partnerteam notice for each new invitation reply, every 5 minutes, with retry.
router.get("/lg-selected-notifications", requireCronSecret, runJob("lg-selected-notifications", sendSelectedNotifications));
// Selected · Haarlem 30 (29 Dec 2026): prospect contact details erased 90 days after the last meaningful interaction, daily.
router.get("/lg-selected-retention", requireCronSecret, runJob("lg-selected-retention", eraseSelectedContacts));
router.get("/lg-calendar-date-gaps", requireCronSecret, runJob("lg-calendar-date-gaps", () => sendCalendarDateGapsNotice()));

export default router;
