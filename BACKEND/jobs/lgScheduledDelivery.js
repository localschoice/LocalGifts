/**
 * jobs/lgScheduledDelivery.js
 *
 * Delivers Localgifts scheduled with "Schedule Delivery" once their
 * scheduled_at time is due (brief §6). Runs every 5 minutes via node-cron
 * (local) / the /api/cron/lg-scheduled-delivery route in production. In production the
 * 5-minute trigger is a Supabase pg_cron job calling that route (Vercel's free plan only
 * allows daily crons, which would delay a gift by up to 24h) - see
 * scripts/supabase-cron-scheduled-delivery.sql. The daily vercel.json entry stays as a backup;
 * claimInstanceForDelivery() makes overlapping triggers safe.
 *
 * Review #6 (Scheduled sending) rules this job enforces:
 *   - Entirely automatic: nothing here, or anywhere before it, waits for a
 *     business/admin click. Sending happens at the buyer-selected time.
 *   - A gift stays 'scheduled' until the email has ACTUALLY been sent; only
 *     then does it become 'delivered' with a real `delivered_at`.
 *   - No duplicates: each instance is claimed with a compare-and-set before
 *     sending (claimInstanceForDelivery), so overlapping runs can't both send.
 *   - Failures are retried automatically (bounded, with backoff) — the gift
 *     itself always stays valid. Only after the retries are exhausted does it
 *     wait for a manual Resend, which is recovery only.
 */

import {
  getDueScheduledInstances,
  claimInstanceForDelivery,
  markGiftInstanceDelivered,
  recordDeliveryAttempt,
  MAX_SCHEDULED_DELIVERY_ATTEMPTS,
} from '../services/lg.delivery.service.js';
import { markGiftInstanceDeliveryFailed } from '../services/lg.webhook.service.js';
import { sendLgGiftReceivedEmail } from '../lib/email.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';

export async function deliverScheduledGifts() {
  const due = await getDueScheduledInstances();

  if (!due.length) {
    console.log('[lgScheduledDelivery] No scheduled gifts due');
    return { delivered: 0, failed: 0, skipped: 0 };
  }

  let delivered = 0;
  let failed = 0;
  let skipped = 0;

  for (const instance of due) {
    try {
      // Another run already owns this instance — skip, never double-send.
      if (!(await claimInstanceForDelivery(instance))) {
        skipped++;
        continue;
      }
    } catch (err) {
      console.error(`[lgScheduledDelivery] Could not claim gift_instance=${instance.id}:`, err.message);
      failed++;
      continue;
    }

    let sendResult;
    try {
      const locale = instance.payment?.locale ?? 'nl';

      sendResult = await sendLgGiftReceivedEmail({
        to: instance.recipient_email,
        recipientName: instance.recipient_name,
        senderName: instance.sender_name ?? instance.buyer_name,
        secureToken: instance.secure_token,
        // Bug fix: occasion wasn't selected by getDueScheduledInstances nor
        // passed here, so every "Send later" (scheduled) recipient email
        // also fell to the generic banner text — same bug as the "Send Now"
        // path in lg.webhook.controller.js, fixed alongside this one.
        occasion: instance.occasion,
        locale,
      });
    } catch (err) {
      console.error(`[lgScheduledDelivery] Failed to deliver gift_instance=${instance.id}:`, err.message);
      await recordDeliveryAttempt(instance, { ok: false, errorMessage: err.message });
      // The claim already counted this attempt. Notify the buyer/merchant on
      // the first failure and again once retries run out — not on every retry.
      const attemptsNow = (instance.delivery_attempts ?? 0) + 1;
      const isFirstFailure = instance.status !== 'delivery_failed';
      const retriesExhausted = attemptsNow >= MAX_SCHEDULED_DELIVERY_ATTEMPTS;
      await markGiftInstanceDeliveryFailed(instance.id, err.message, {
        countAttempt: false,
        clearDeliveredAt: true,
        notify: isFirstFailure || retriesExhausted,
        willRetry: !retriesExhausted,
      });
      failed++;
      continue;
    }

    // Email is out — only now does the gift become 'delivered' (stamping the
    // real send time + Resend message id for the bounce webhook). A2: a
    // database error here is not a failed send, so it must not lead to a
    // second email. One retry, then a loud alert: the row stays 'scheduled'
    // and would be sent again once the lease lapses.
    try {
      await markGiftInstanceDelivered(instance, sendResult.messageId)
        .catch(() => markGiftInstanceDelivered(instance, sendResult.messageId));
      await recordDeliveryAttempt(instance, { ok: true });
      delivered++;
    } catch (err) {
      captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'Scheduled Gift email was sent, but the Gift could not be marked delivered', { giftInstanceId: instance.id, error: err.message });
      failed++;
    }
  }

  console.log(
    `[lgScheduledDelivery] Delivered ${delivered} gift(s)` +
    `${failed ? `, ${failed} failed (auto-retry, max ${MAX_SCHEDULED_DELIVERY_ATTEMPTS} attempts)` : ''}` +
    `${skipped ? `, ${skipped} skipped (claimed by another run)` : ''}`
  );
  return { delivered, failed, skipped };
}
