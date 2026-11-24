/**
 * jobs/expireClaims.js
 *
 * Expires all claims that have been 'pending' for more than 60 minutes.
 * Runs every hour via node-cron.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from '../services/activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { CLAIM_EXPIRY_MINUTES } from '../constants/claims.js';

export async function expirePendingClaims() {
  const cutoff = new Date(Date.now() - CLAIM_EXPIRY_MINUTES * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from('claims')
    .update({ status: 'expired', resolved_at: new Date().toISOString() })
    .eq('status', 'pending')
    .lt('created_at', cutoff)
    .select('id, customer_id, deal_title, location_name');

  if (error) {
    console.error('[expireClaims] Failed:', error.message);
    return;
  }

  const count = data?.length ?? 0;
  if (count > 0) {
    console.log(`[expireClaims] Expired ${count} claim${count !== 1 ? 's' : ''} older than ${CLAIM_EXPIRY_MINUTES} minutes`);

    for (const claim of data) {
      if (!claim.customer_id) continue;
      createActivity({
        customerId:  claim.customer_id,
        type:        ACTIVITY_TYPE.BENEFIT_EXPIRED,
        title:       'Benefit request expired',
        description: `${claim.deal_title} at ${claim.location_name ?? 'venue'}`,
        metadata:    { claim_id: claim.id },
      });
    }
  } else {
    console.log('[expireClaims] No claims to expire');
  }
}
