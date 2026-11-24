/**
 * scripts/smoke-test-delivery-schedule.js
 *
 * LocalGifts 1.0 section 8 + 14 - scheduled delivery details, live against the real backend + database (migration 194 applied):
 *   - the scheduled time zone is stored (default Europe/Amsterdam, or the one sent), validated, and carried onto the gift and the confirmation
 *   - the 3-month maximum is enforced on creation
 *   - rescheduling and cancelling a delivery are both recorded in gift_schedule_history (who, when, from -> to) and visible to admin
 *   - a cancelled delivery is never picked up by the delivery job; rescheduling revives the SAME gift (no new gift is created)
 * Real Mollie test-mode payment through the real webhook handler; "[SMOKE TEST]" rows are kept (repo convention) but parked as cancelled.
 *
 * Usage (from BACKEND/): node scripts/smoke-test-delivery-schedule.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { rescheduleGivenGift, cancelScheduledGivenGift } from '../services/lg.customer.service.js';
import { getDueScheduledInstances } from '../services/lg.delivery.service.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-sched-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-sched-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id, email').eq('email', 'admin@localgifts.com').single();
const TOKEN = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin', scope: 'all' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const createIntent = (b) => call('POST', '/api/lg/checkout/intent', b);
const patchIntent = (id, b) => call('PATCH', `/api/lg/checkout/intent/${id}`, b);
const pay = (id, b = {}) => call('POST', `/api/lg/checkout/intent/${id}/pay`, b, { 'Idempotency-Key': crypto.randomUUID() });
async function complete(paymentId) {
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
}

const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Delivery schedule ${RUN}`, slug: `smoke-test-delivery-schedule-${RUN}`, category: 'Bar & Café',
  description_nl: 'Test', description_en: 'Test', address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink',
  price_cents: 6900, offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published',
}).select().single();
const days = (n) => new Date(Date.now() + n * 24 * 3600e3).toISOString();
const base = { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', recipient_email: RECIPIENT, occasion: 'Birthday', buyer_email: BUYER, locale: 'en', delivery_mode: 'scheduled' };

console.log('\n-- Time zone --');
let r = await createIntent({ ...base, scheduled_at: days(5) });
check('a scheduled delivery defaults to Europe/Amsterdam', r.status === 201 && r.body.scheduled_timezone === 'Europe/Amsterdam', JSON.stringify(r.body));
const intentId = r.body.intent_id;
r = await patchIntent(intentId, { ...base, scheduled_at: days(6), scheduled_timezone: 'America/New_York' });
check('the zone the buyer scheduled in is stored', r.status === 200 && r.body.scheduled_timezone === 'America/New_York', JSON.stringify(r.body));
r = await patchIntent(intentId, { ...base, scheduled_at: days(6) });
check('a PATCH that does not mention the zone keeps it', r.status === 200 && r.body.scheduled_timezone === 'America/New_York');
check('an invalid zone is refused (400)', (await createIntent({ ...base, scheduled_at: days(5), scheduled_timezone: 'Mars/Olympus' })).status === 400);
r = await createIntent({ ...base, delivery_mode: 'now' });
check('a send-now delivery has no scheduled zone', r.status === 201 && r.body.scheduled_timezone === null, JSON.stringify(r.body));
check('3 months ahead is the limit: 4 months is refused (400)', (await createIntent({ ...base, scheduled_at: days(125) })).status === 400);
check('... and 2 months is fine (201)', (await createIntent({ ...base, scheduled_at: days(60) })).status === 201);

r = await patchIntent(intentId, { ...base, scheduled_at: days(6), scheduled_timezone: 'Europe/Amsterdam' });
const payRes = await pay(intentId, { recipient_email_confirm: RECIPIENT });
await complete(payRes.body.payment_id);
const { data: inst } = await supabaseAdmin.from('gift_instances').select('id, scheduled_timezone, status').eq('payment_id', payRes.body.payment_id).single();
check('the paid gift carries the zone and is Scheduled', inst.scheduled_timezone === 'Europe/Amsterdam' && inst.status === 'scheduled', JSON.stringify(inst));
const st = await call('GET', `/api/lg/checkout/${payRes.body.payment_id}/status`);
check('the confirmation returns the zone', st.body.scheduled_timezone === 'Europe/Amsterdam', JSON.stringify(st.body));

console.log('\n-- Reschedule and cancel are audited; the same gift is revived --');
const { data: profile } = await supabaseAdmin.from('profiles').select('id').limit(1).single();
await supabaseAdmin.from('gift_instances').update({ buyer_profile_id: profile.id }).eq('id', inst.id); // the buyer's own account (guests cannot manage a delivery)
const before = (await supabaseAdmin.from('gift_instances').select('scheduled_at').eq('id', inst.id).single()).data.scheduled_at;
const newTime = days(20);
await rescheduleGivenGift(inst.id, profile.id, newTime);
await new Promise((res) => setTimeout(res, 600));
await cancelScheduledGivenGift(inst.id, profile.id);
const { data: hist } = await supabaseAdmin.from('gift_schedule_history').select('*').eq('gift_instance_id', inst.id).order('created_at');
check('the reschedule is recorded (from -> to, by the customer)', hist.some((h) => h.event === 'rescheduled' && h.actor_type === 'customer' && Date.parse(h.previous_scheduled_at) === Date.parse(before) && Date.parse(h.new_scheduled_at) === Date.parse(newTime)), JSON.stringify(hist));
check('the cancellation is recorded (which time it had, by the customer, no new time)', hist.some((h) => h.event === 'cancelled' && h.actor_type === 'customer' && Date.parse(h.previous_scheduled_at) === Date.parse(newTime) && h.new_scheduled_at === null && h.changed_by === profile.id), JSON.stringify(hist));
check('cancelling twice is a harmless no-op (no second history row)', await (async () => { await cancelScheduledGivenGift(inst.id, profile.id); const { data } = await supabaseAdmin.from('gift_schedule_history').select('id').eq('gift_instance_id', inst.id).eq('event', 'cancelled'); return data.length === 1; })());

await supabaseAdmin.from('gift_instances').update({ scheduled_at: new Date(Date.now() - 3600e3).toISOString() }).eq('id', inst.id); // now "due"
const due = await getDueScheduledInstances();
check('a cancelled delivery is never picked up by the delivery job, even when due', !due.some((d) => d.id === inst.id));
await rescheduleGivenGift(inst.id, profile.id, days(30));
const after = (await supabaseAdmin.from('gift_instances').select('id, status, schedule_cancelled_at').eq('id', inst.id).single()).data;
check('rescheduling revives the SAME gift (no new gift), no longer cancelled', after.id === inst.id && after.status === 'scheduled' && after.schedule_cancelled_at === null, JSON.stringify(after));

const detail = await call('GET', `/api/admin/lg/instances/${inst.id}`, undefined, { Authorization: `Bearer ${TOKEN}` });
check('admin sees both changes in the gift detail, with the zone', detail.status === 200 && detail.body.schedule_history.filter((h) => h.event === 'rescheduled').length === 2 && detail.body.schedule_history.some((h) => h.event === 'cancelled') && detail.body.scheduled_timezone === 'Europe/Amsterdam', JSON.stringify(detail.body.schedule_history));

// park it so nothing is ever sent from this test
await supabaseAdmin.from('gift_instances').update({ scheduled_at: days(90), schedule_cancelled_at: new Date().toISOString() }).eq('id', inst.id);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
