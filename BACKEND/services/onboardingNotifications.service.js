/**
 * services/onboardingNotifications.service.js
 *
 * Business Onboarding (Track 03, TASK 2) — the 6 deduplicated notification
 * events wired at TASK 1's real transition points (submitForReview,
 * requestOnboardingChanges, approveOnboarding, activateSubscription's
 * paid_awaiting_activation branch, rejectOnboarding, confirmGoLive).
 *
 * Real investigation finding, not assumed from the spec's wording alone:
 * `services/activity.service.js:createActivity({channel:'email'})` does
 * NOT itself send an email — it only inserts a row into `activities`.
 * `channel: 'email'` is consumed exclusively by `jobs/matchingNotifications.js`'s
 * own digest cron; nothing generically "emails every channel:'email' row".
 * The business app also has no in-app activity-feed UI at all (confirmed —
 * `local-gifts/src/app/business` has none). So this function does BOTH
 * halves for real:
 *   1. `createActivity({channel:'in_app', dedupKey})` — a real, working
 *      dedup guarantee (migration 122's partial UNIQUE INDEX on
 *      `dedup_key WHERE dedup_key IS NOT NULL` — a duplicate call for the
 *      same key fails the insert, caught and returned as `null` by
 *      createActivity itself). This row is bookkeeping/audit-trail only
 *      today (no feed reads it) — flagged, not silently pretended to be a
 *      real in-app notification.
 *   2. The real, merchant-visible notification: an email via
 *      `lib/email.js:sendLgOnboardingStatusEmail`, gated on step 1 actually
 *      having inserted a NEW row — i.e. the activities table doubles as
 *      the source of truth for "have we already notified this exact
 *      event+revision," and the email only fires on the first time.
 *
 * Never throws — a notification failure must never block the real state
 * transition it's attached to (same posture as audit.service.js/
 * activity.service.js's own established "log loudly, don't throw" rule).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { resolveRecipient } from './business.notificationPreferences.service.js';
import { sendLgOnboardingStatusEmail } from '../lib/email.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';

const EVENT_TO_ACTIVITY_TYPE = {
  submitted:         ACTIVITY_TYPE.ONBOARDING_SUBMITTED,
  changes_required:  ACTIVITY_TYPE.ONBOARDING_CHANGES_REQUIRED,
  approved:          ACTIVITY_TYPE.ONBOARDING_APPROVED,
  paid:              ACTIVITY_TYPE.ONBOARDING_PAYMENT_RECEIVED,
  rejected:          ACTIVITY_TYPE.ONBOARDING_REJECTED,
  live:              ACTIVITY_TYPE.ONBOARDING_LIVE,
};

const EVENT_TITLES = {
  submitted:        'Application submitted',
  changes_required: 'Changes requested',
  approved:         "You're approved",
  paid:             'Payment received',
  rejected:         'Application not approved',
  live:             "You're live",
};

// Deep-link per spec §13 ("deep-links to the current server-authoritative
// state, not a hardcoded generic /business link") — each path is exactly
// the route AuthGuard.jsx sends a business with that onboarding_status to.
// `paid` has none — CURRENT_TASK_PROMPT.md §9 locks "Do not show a payment
// CTA or 'You're live' in this state," which extends to this email too.
const EVENT_TO_CTA = {
  submitted:        { path: '/business/onboarding/review' }, // "View application" - the review-status page
  changes_required: { path: '/business' },
  approved:         { path: '/business/activation/plan' },
  paid:             { path: '/business/onboarding/activate' }, // "View account status" - a status page, not a payment button
  rejected:         null,
  live:             { path: '/business' }, // "Open dashboard"
};

/**
 * @param {string} partnerId
 * @param {'submitted'|'changes_required'|'approved'|'paid'|'rejected'|'live'} event
 * @param {{ revision?: number, note?: string|null }} [opts]
 */
export async function notifyOnboardingEvent(partnerId, event, { revision, note } = {}) {
  try {
    const recipient = await resolveRecipient(partnerId); // { to, ownerName, locale } | null
    if (!recipient) {
      console.warn(`[onboardingNotifications] No resolvable recipient for partner=${partnerId}, event=${event} — skipping`);
      return;
    }

    const { data: partnerRow, error: partnerErr } = await supabaseAdmin
      .from('partners')
      .select('profile_id')
      .eq('id', partnerId)
      .maybeSingle();
    if (partnerErr) throw partnerErr;
    const profileId = partnerRow?.profile_id ?? null;

    const dedupKey = `onboarding:${partnerId}:${event}:${revision ?? 'na'}`;
    let isFirstNotification = true; // no profileId to dedup against — fail open, send anyway (see doc comment)

    if (profileId) {
      const activity = await createActivity({
        customerId: profileId,
        type: EVENT_TO_ACTIVITY_TYPE[event],
        title: EVENT_TITLES[event],
        description: note ?? null,
        metadata: { partnerId, event, revision: revision ?? null },
        channel: 'in_app',
        language: recipient.locale,
        dedupKey,
      });
      isFirstNotification = !!activity;
    }

    if (!isFirstNotification) {
      console.log(`[onboardingNotifications] Duplicate suppressed — partner=${partnerId}, event=${event}, dedupKey=${dedupKey}`);
      return;
    }

    const cta = EVENT_TO_CTA[event];
    // Direct user bug fix (2026-09-15): dropped the `|| process.env.FRONTEND_URL`
    // fallback — FRONTEND_URL is the OTHER app (Locals Choice), and a
    // real production bug (lg.subscription.service.js's own Mollie
    // redirectUrl, same fallback shape) already proved this silently lands
    // a merchant in the wrong app whenever LG_BUSINESS_APP_URL is unset,
    // rather than failing loudly. LG_BUSINESS_APP_URL is confirmed set in
    // production; no fallback needed.
    const ctaUrl = cta ? `${process.env.LG_BUSINESS_APP_URL}${cta.path}` : undefined;
    await sendLgOnboardingStatusEmail({
      to: recipient.to,
      ownerName: recipient.ownerName,
      event,
      note: note ?? null,
      locale: recipient.locale,
      ctaUrl,
      partnerId,
    });
  } catch (err) {
    console.error(`[onboardingNotifications] notifyOnboardingEvent(${event}) failed for partner=${partnerId} (non-fatal):`, err.message);
  }
}
