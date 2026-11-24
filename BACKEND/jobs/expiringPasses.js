/**
 * jobs/expiringPasses.js
 *
 * Notifies customers whose active pass expires within the next 3 days.
 * Runs daily via node-cron. Dedup guard: skips passes that already have a
 * PASS_EXPIRING_SOON activity recorded, so a pass is only notified once.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity, activityExistsForMetadata } from '../services/activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { PASS_TYPE_LABELS } from '../constants/passes.js';

const WARNING_WINDOW_DAYS = 3;

export async function notifyExpiringPasses() {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + WARNING_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const { data: passes, error } = await supabaseAdmin
    .from('passes')
    .select('id, pass_type, expiration_date, customer_id')
    .eq('status', 'active')
    .not('customer_id', 'is', null)
    .gte('expiration_date', now.toISOString())
    .lte('expiration_date', windowEnd.toISOString());

  if (error) {
    console.error('[expiringPasses] Failed:', error.message);
    return;
  }

  let notified = 0;
  for (const pass of passes ?? []) {
    const alreadyNotified = await activityExistsForMetadata(ACTIVITY_TYPE.PASS_EXPIRING_SOON, { pass_id: pass.id });
    if (alreadyNotified) continue;

    const label = PASS_TYPE_LABELS[pass.pass_type] ?? pass.pass_type;
    await createActivity({
      customerId:  pass.customer_id,
      type:        ACTIVITY_TYPE.PASS_EXPIRING_SOON,
      title:       'Pass expiring soon',
      description: `${label} expires on ${new Date(pass.expiration_date).toLocaleDateString()}`,
      metadata:    { pass_id: pass.id, expiration_date: pass.expiration_date },
    });
    notified++;
  }

  if (notified > 0) {
    console.log(`[expiringPasses] Notified ${notified} customer(s) of an upcoming pass expiration`);
  } else {
    console.log('[expiringPasses] No passes expiring soon to notify');
  }
}
