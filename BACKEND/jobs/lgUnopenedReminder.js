/**
 * jobs/lgUnopenedReminder.js
 *
 * G02, review-doc item 5 ("Modern Email Templates") E13 "Unopened Reminder":
 * a one-time nudge for a Gift that was delivered but never revealed
 * (services/lg.reveal.service.js:getUnopenedReminderCandidates).
 *
 * A2: the reminder is claimed BEFORE it is sent, so of two overlapping runs
 * only one sends, and a Gift opened or refunded in the meantime is not
 * claimed at all. A failed send gives the claim back; a crash between claim
 * and send loses this optional reminder rather than sending it twice.
 */

import { getUnopenedReminderCandidates, markUnopenedReminderSent, releaseUnopenedReminder } from '../services/lg.reveal.service.js';
import { sendLgUnopenedGiftReminderEmail } from '../lib/email.js';

export async function sendUnopenedGiftReminders() {
  const candidates = await getUnopenedReminderCandidates();

  if (!candidates.length) {
    console.log('[lgUnopenedReminder] No unopened gifts due for a reminder');
    return;
  }

  let sent = 0;
  let failed = 0;

  for (const instance of candidates) {
    try {
      if (!(await markUnopenedReminderSent(instance.id))) continue; // another run has it, or the Gift is no longer eligible

      try {
        await sendLgUnopenedGiftReminderEmail({
          to: instance.recipient_email,
          recipientName: instance.recipient_name,
          senderName: instance.sender_name ?? instance.buyer_name,
          secureToken: instance.secure_token,
          occasion: instance.occasion,
          locale: instance.payment?.locale ?? 'nl',
        });
        sent++;
      } catch (err) {
        await releaseUnopenedReminder(instance.id);
        throw err;
      }
    } catch (err) {
      console.error(`[lgUnopenedReminder] Failed to remind gift_instance=${instance.id}:`, err.message);
      failed++;
    }
  }

  console.log(`[lgUnopenedReminder] Sent ${sent} reminder(s)${failed ? `, ${failed} failed` : ''}`);
}
