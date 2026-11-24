/**
 * jobs/lgWeeklySummary.js
 *
 * weekly.summary (spec §11, Phase 3, TASK 9) — the last of the four
 * merchant notifications §9 groups under one "Notifications & language"
 * screen. Reuses TASK 8's storage/gating (`lg_notification_preferences`,
 * `shouldNotify`, `resolveRecipient`) — this job only adds the sweep +
 * digest content + send.
 *
 * ─── Which partners get swept ────────────────────────────────────────────
 * Only partners who have ever created at least one LG gift (a real signal
 * of "has actually used Localgifts") — not every partner in the database.
 * Sending a weekly "you had 0 sales" email to a business that's never
 * touched LG at all would be noise, not a useful digest. A partner who
 * created a gift once but never sold anything still gets swept (and would
 * correctly see all-zero numbers) — the bar is "has LG gift templates",
 * not "has LG sales this week".
 *
 * ─── Digest content (design decision, not spec-given) ────────────────────
 * The spec doesn't specify exact digest content. Chosen, all scoped to the
 * partner's own locations over the past 7 days:
 *   - New sales count + revenue — gift_instances created in the window
 *     (every gift_instances row already represents a completed sale; rows
 *     are only ever created on a 'paid' Mollie webhook, see
 *     lg.webhook.service.js:insertGiftInstance — no extra status filter
 *     needed, same as business.lg.service.js:getDashboard's own count)
 *   - Redemptions count — gift_redemptions, result='success', in the
 *     window (same result='success' filter TASK 7's checkRefundEligibility
 *     used, for the same reason: gift_redemptions also carries rejected-
 *     attempt rows that must not be counted as real activity)
 *   - Delivery failures count — gift_instances currently
 *     status=delivery_failed, updated_at in the window. Approximation,
 *     stated plainly: gift_instances has no dedicated "delivery failed at"
 *     timestamp, but updated_at is trigger-maintained (117_localgifts_core.sql)
 *     and markGiftInstanceDeliveryFailed is the only thing that touches a
 *     delivery-failed row after creation, so this is accurate in practice.
 *   - Reviews received count — gift_reviews, submitted_at NOT NULL, in the
 *     window (submitted, not just invited — an unanswered invite isn't a
 *     "review received"). Genuinely available and queryable (confirmed via
 *     services/lg.review.service.js), included per the brief's invitation
 *     to add any other real, useful metric found during investigation.
 *
 * ─── Per-partner error isolation ──────────────────────────────────────────
 * One partner's digest-gathering or send failure must never stop the sweep
 * for the rest — same try/catch-inside-the-loop, log-and-continue pattern
 * jobs/matchingNotifications.js already uses for its own per-customer send.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { NOTIFICATION_EVENT } from '../constants/lgNotifications.js';
import { shouldNotify, resolveRecipient } from '../services/business.notificationPreferences.service.js';
import { sendLgWeeklySummaryEmail } from '../lib/email.js';

const WINDOW_DAYS = 7;

/**
 * Resolves the distinct partner_ids that have ever created at least one LG
 * gift — see this file's doc comment for why this is the sweep population,
 * not every partner in the database.
 */
async function getLgActivePartnerIds() {
  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select('location:locations(partner_id)');
  if (error) throw error;

  const ids = new Set();
  for (const row of data ?? []) {
    if (row.location?.partner_id) ids.add(row.location.partner_id);
  }
  return [...ids];
}

/**
 * Gathers this partner's digest numbers for [periodStart, periodEnd) across
 * ALL of their locations (a partner can own more than one — TASK 2 confirmed
 * this is real in this project, not a hypothetical).
 */
async function gatherDigest(partnerId, periodStart, periodEnd) {
  const { data: locations, error: locErr } = await supabaseAdmin
    .from('locations')
    .select('id')
    .eq('partner_id', partnerId);
  if (locErr) throw locErr;

  const locationIds = (locations ?? []).map((l) => l.id);
  if (!locationIds.length) return null;

  const startIso = periodStart.toISOString();
  const endIso = periodEnd.toISOString();

  const [
    { data: instances, error: instancesErr },
    { count: redemptionsCount, error: redemptionsErr },
    { count: deliveryFailuresCount, error: deliveryErr },
    { count: reviewsCount, error: reviewsErr },
  ] = await Promise.all([
    supabaseAdmin.from('gift_instances').select('price_paid_cents').in('location_id', locationIds).gte('created_at', startIso).lt('created_at', endIso),
    supabaseAdmin.from('gift_redemptions').select('id', { count: 'exact', head: true }).in('location_id', locationIds).eq('result', 'success').gte('redeemed_at', startIso).lt('redeemed_at', endIso),
    supabaseAdmin.from('gift_instances').select('id', { count: 'exact', head: true }).in('location_id', locationIds).eq('status', GIFT_INSTANCE_STATUS.DELIVERY_FAILED).gte('updated_at', startIso).lt('updated_at', endIso),
    supabaseAdmin.from('gift_reviews').select('id', { count: 'exact', head: true }).in('location_id', locationIds).not('submitted_at', 'is', null).gte('submitted_at', startIso).lt('submitted_at', endIso),
  ]);

  if (instancesErr) throw instancesErr;
  if (redemptionsErr) throw redemptionsErr;
  if (deliveryErr) throw deliveryErr;
  if (reviewsErr) throw reviewsErr;

  return {
    salesCount: (instances ?? []).length,
    revenueCents: (instances ?? []).reduce((sum, i) => sum + (i.price_paid_cents ?? 0), 0),
    redemptionsCount: redemptionsCount ?? 0,
    deliveryFailuresCount: deliveryFailuresCount ?? 0,
    reviewsCount: reviewsCount ?? 0,
  };
}

/**
 * Sends the weekly digest to every LG-active partner with the preference
 * enabled, for the 7 days ending now.
 *
 * @param {object} [opts]
 * @param {string[]} [opts.partnerIds] - restrict the sweep to exactly these
 *   partner ids, instead of every LG-active partner in the database. Real
 *   production calls (node-cron, the Vercel cron route) never pass this —
 *   they sweep everyone, which is the actual point of the job. This exists
 *   specifically so a manual/test invocation can be scoped to synthetic
 *   `[SMOKE TEST]` partners without emailing real merchants — see
 *   scripts/smoke-test-lg-weekly-summary.js.
 */
export async function sendLgWeeklySummaries({ partnerIds } = {}) {
  const periodEnd = new Date();
  const periodStart = new Date(periodEnd.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const targetPartnerIds = partnerIds ?? await getLgActivePartnerIds();

  if (!targetPartnerIds.length) {
    console.log('[lgWeeklySummary] No LG-active partners to sweep');
    return { sent: 0, skipped: 0, failed: 0, total: 0 };
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const partnerId of targetPartnerIds) {
    try {
      const enabled = await shouldNotify(partnerId, NOTIFICATION_EVENT.WEEKLY_SUMMARY);
      if (!enabled) {
        skipped++;
        continue;
      }

      const recipient = await resolveRecipient(partnerId);
      if (!recipient) {
        skipped++;
        continue;
      }

      const digest = await gatherDigest(partnerId, periodStart, periodEnd);
      if (!digest) {
        // No locations at all — nothing meaningful to summarize.
        skipped++;
        continue;
      }

      await sendLgWeeklySummaryEmail({
        to: recipient.to,
        ownerName: recipient.ownerName,
        periodStart,
        periodEnd,
        ...digest,
        locale: recipient.locale,
        idempotencyKey: `lg-weekly:${partnerId}:${periodEnd.toISOString().slice(0, 10)}`, // A2: an overlapping or repeated run the same day sends once
      });
      sent++;
      console.log(`[lgWeeklySummary] Sent weekly summary to partner ${partnerId} (${recipient.to}) — sales=${digest.salesCount} revenue=${digest.revenueCents}c redemptions=${digest.redemptionsCount} deliveryFailures=${digest.deliveryFailuresCount} reviews=${digest.reviewsCount}`);
    } catch (err) {
      // A single partner's failure must never stop the sweep for the rest
      // — same isolation pattern jobs/matchingNotifications.js uses per
      // customer.
      failed++;
      console.error(`[lgWeeklySummary] Failed for partner ${partnerId} (sweep continues):`, err.message);
    }
  }

  console.log(`[lgWeeklySummary] Sweep complete — sent=${sent} skipped=${skipped} failed=${failed} total=${targetPartnerIds.length}`);
  return { sent, skipped, failed, total: targetPartnerIds.length };
}
