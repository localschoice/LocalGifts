/**
 * jobs/lgBusinessUpdateDigest.js
 *
 * Review-doc item 5 ("Modern Email Templates") E16 "Business Update" —
 * direct user request: send exactly ONE email per business summarising
 * everything an admin changed, however many separate saves/admin surfaces
 * that happened across (see services/businessUpdateQueue.service.js's own
 * header comment for the full design). Runs frequently (every 5 minutes)
 * so the debounce window itself — not the cron interval — controls how
 * fast a business actually hears about a correction once an admin's
 * editing session goes quiet.
 */

import { getDuePartnerIds, getPendingUpdatesForPartner, markUpdatesNotified, releaseUpdatesNotified } from '../services/businessUpdateQueue.service.js';
import { resolveRecipient } from '../services/business.notificationPreferences.service.js';
import { sendLgBusinessUpdateEmail } from '../lib/email.js';

export async function sendBusinessUpdateDigests() {
  const partnerIds = await getDuePartnerIds();

  if (!partnerIds.length) {
    console.log('[lgBusinessUpdateDigest] No business-update digests due');
    return;
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const partnerId of partnerIds) {
    try {
      const pending = await getPendingUpdatesForPartner(partnerId);
      if (!pending.length) continue; // race: already drained by a concurrent run

      const recipient = await resolveRecipient(partnerId);
      if (!recipient) {
        // No real email on file — mark notified anyway so this batch
        // doesn't sit pending forever re-querying as "due" every sweep.
        await markUpdatesNotified(pending.map((row) => row.id));
        skipped++;
        continue;
      }

      const claimed = new Set(await markUpdatesNotified(pending.map((row) => row.id)));
      const batch = pending.filter((row) => claimed.has(row.id));
      if (!batch.length) continue; // a concurrent run claimed them first

      try {
        await sendLgBusinessUpdateEmail({
          to: recipient.to,
          ownerName: recipient.ownerName,
          locale: recipient.locale,
          updates: batch.map((row) => ({
            entityType: row.entity_type,
            entityLabel: row.entity_label,
            fieldChanges: row.field_changes,
          })),
        });
        sent++;
      } catch (err) {
        await releaseUpdatesNotified(batch.map((row) => row.id));
        throw err;
      }
    } catch (err) {
      console.error(`[lgBusinessUpdateDigest] Failed to send digest for partner=${partnerId}:`, err.message);
      failed++;
    }
  }

  console.log(`[lgBusinessUpdateDigest] Sent ${sent} digest(s)${skipped ? `, ${skipped} skipped (no recipient)` : ''}${failed ? `, ${failed} failed` : ''}`);
}
