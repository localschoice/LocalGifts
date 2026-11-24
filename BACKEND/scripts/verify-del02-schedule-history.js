/**
 * scripts/verify-del02-schedule-history.js
 *
 * One-shot verification for DEL-02 (spec v3.1 §18 Definition of Done):
 * rescheduleGivenGift() now writes an append-only history row (migration
 * 176_gift_schedule_history.sql) instead of silently overwriting
 * scheduled_at. Creates a disposable [SMOKE TEST] fixture (not a real
 * customer's data), exercises the real service function, confirms the
 * history row lands, then deletes everything it created.
 *
 * Usage: node scripts/verify-del02-schedule-history.js
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { rescheduleGivenGift } from '../services/lg.customer.service.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function cleanup({ authUserId, partnerId, locationId, giftId, instanceId }) {
  if (instanceId) await supabaseAdmin.from('gift_instances').delete().eq('id', instanceId);
  if (giftId) await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  if (locationId) await supabaseAdmin.from('locations').delete().eq('id', locationId);
  if (partnerId) await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  if (authUserId) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUserId);
    await supabaseAdmin.from('profiles').delete().eq('id', authUserId);
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
  }
}

async function main() {
  const { error: tableErr } = await supabaseAdmin.from('gift_schedule_history').select('id').limit(1);
  if (tableErr) {
    console.log('FAIL — table not reachable:', tableErr.message);
    process.exit(1);
  }
  console.log('PASS — gift_schedule_history table exists');

  const email = `delivered+lg-del02-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] DEL-02' },
  });
  if (authErr) throw new Error(`createUser: ${authErr.message}`);
  const authUserId = authUser.user.id;
  await supabaseAdmin.from('profiles').insert({ id: authUserId, name: '[SMOKE TEST] DEL-02', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUserId, role: 'partner' });

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] DEL-02 Partner ${RUN_ID}`, email,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: authUserId, active: true, status: 'active',
  }).select().single();

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] DEL-02 Location ${RUN_ID}`,
    slug: `smoke-test-del02-location-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie.', description_en: 'Test location.',
    address: 'Test Street 1', active: true, partner_id: partner.id,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'offer',
    title_nl: '[SMOKE TEST] DEL-02 Gift', title_en: '[SMOKE TEST] DEL-02 Gift',
    category: 'eat_drink', price_cents: 2500, offer_conditions_en: 'Test.',
    validity_days: 90, status: 'published',
  }).select().single();

  const originalScheduledAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data: instance, error: instErr } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id,
    location_id: location.id,
    type: gift.type,
    buyer_profile_id: authUserId,
    buyer_email: email,
    buyer_name: '[SMOKE TEST] DEL-02',
    is_gift: true,
    recipient_name: '[SMOKE TEST] Recipient',
    recipient_email: `delivered+lg-del02-recipient-${RUN_ID}@resend.dev`,
    price_paid_cents: gift.price_cents,
    status: 'scheduled',
    scheduled_at: originalScheduledAt,
  }).select().single();
  if (instErr) throw new Error(`insert instance: ${instErr.message}`);

  const ids = { authUserId, partnerId: partner.id, locationId: location.id, giftId: gift.id, instanceId: instance.id };

  try {
    const newScheduledAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const updated = await rescheduleGivenGift(instance.id, authUserId, newScheduledAt);
    console.log('RESCHEDULE_RESULT:', JSON.stringify(updated));

    await new Promise((r) => setTimeout(r, 1200)); // let the fire-and-forget history insert land

    const { data: historyRows, error: historyErr } = await supabaseAdmin
      .from('gift_schedule_history')
      .select('*')
      .eq('gift_instance_id', instance.id);
    if (historyErr) throw new Error(`read history: ${historyErr.message}`);

    if (historyRows.length !== 1) {
      console.log(`FAIL — expected exactly 1 history row, found ${historyRows.length}`);
      process.exit(1);
    }
    const row = historyRows[0];
    const prevOk = row.previous_scheduled_at && new Date(row.previous_scheduled_at).getTime() === new Date(originalScheduledAt).getTime();
    const newOk = new Date(row.new_scheduled_at).getTime() === new Date(newScheduledAt).getTime();
    const changedByOk = row.changed_by === authUserId;

    console.log('HISTORY_ROW:', JSON.stringify(row, null, 2));
    console.log('previous_scheduled_at correct:', prevOk);
    console.log('new_scheduled_at correct:', newOk);
    console.log('changed_by correct:', changedByOk);

    if (prevOk && newOk && changedByOk) {
      console.log('OVERALL: PASS — DEL-02 fix verified live');
    } else {
      console.log('OVERALL: FAIL — one or more fields incorrect');
      process.exit(1);
    }
  } finally {
    await cleanup(ids);
    console.log('CLEANUP: done');
  }
}

main().catch((err) => {
  console.log('SCRIPT_ERROR:', err.message, err.stack);
  process.exit(1);
});
