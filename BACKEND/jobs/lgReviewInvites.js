/**
 * jobs/lgReviewInvites.js
 *
 * F01, A2: the review invitation, a while after a verified redemption (the 1st, then the 3rd, 5th, ... of a Gift used in parts; client answer 5,
 * 30 Nov 2026; services/lg.review.service.js:getDueReviewInvites), to the
 * Gift's holder. Never triggered by a purchase or an opening. Each invite is claimed before it is sent, so overlapping runs send it once;
 * a failed send gives the claim back for the next sweep.
 */
import { claimReviewInvite, getDueReviewInvites, releaseReviewInvite, resolveGiftHolderEmail } from '../services/lg.review.service.js';
import { sendLgReviewInviteEmail } from '../lib/email.js';

export async function sendReviewInvites() {
  const due = await getDueReviewInvites();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const review of due) {
    const instance = review.gift_instance;
    try {
      const to = await resolveGiftHolderEmail(instance);
      if (!to || !(await claimReviewInvite(review.id))) {
        skipped++;
        continue;
      }
      try {
        await sendLgReviewInviteEmail({
          to,
          recipientName: instance.recipient_name ?? (instance.is_gift ? null : instance.buyer_name),
          locationName: instance.location?.name,
          reviewToken: review.review_token,
          locale: instance.payment?.locale ?? 'nl',
        });
        sent++;
      } catch (err) {
        await releaseReviewInvite(review.id);
        throw err;
      }
    } catch (err) {
      console.error(`[lgReviewInvites] Failed for review=${review.id}:`, err.message);
      failed++;
    }
  }

  console.log(`[lgReviewInvites] Sent ${sent} invite(s)${skipped ? `, ${skipped} skipped` : ''}${failed ? `, ${failed} failed` : ''}`);
  return { sent, skipped, failed };
}
