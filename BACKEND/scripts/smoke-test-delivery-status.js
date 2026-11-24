/**
 * scripts/smoke-test-delivery-status.js
 *
 * LocalGifts 1.0 section 8 + 14 (Delivery statuses and monitoring) - live checks against the real backend + database:
 *   - the buyer's confirmation reports Ready to Share (share link), Scheduled (scheduled email) and Sending (send now)
 *   - "sent" and "opened" are separate events: opening a gift (also a shared-link gift with no email) records Gift Opened
 *   - the admin deliveries monitor: upcoming / overdue / failed / cancelled / recent views, summary counts, admin-only
 *   - the admin gift detail carries the delivery status and the schedule history
 * Real Mollie test-mode payments completed through the real webhook handler; writes "[SMOKE TEST]" rows (kept, repo convention).
 *
 * Usage (from BACKEND/): node scripts/smoke-test-delivery-status.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-dstatus-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-dstatus-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id, email').eq('email', 'admin@localgifts.com').single();
const TOKEN = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin', scope: 'all' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const adminGet = (path) => call('GET', path, undefined, { Authorization: `Bearer ${TOKEN}` });
const createIntent = (b) => call('POST', '/api/lg/checkout/intent', b);
const pay = (id, b = {}) => call('POST', `/api/lg/checkout/intent/${id}/pay`, b, { 'Idempotency-Key': crypto.randomUUID() });
const status = (paymentId) => call('GET', `/api/lg/checkout/${paymentId}/status`);
async function complete(paymentId) {
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
}

const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Delivery status ${RUN}`, slug: `smoke-test-delivery-status-${RUN}`, category: 'Bar & Café',
  description_nl: 'Test', description_en: 'Test', address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink',
  price_cents: 6900, offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published',
}).select().single();
const base = { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER, locale: 'en' };

console.log('\n-- Share it yourself: Ready to Share, then Gift Opened --');
let r = await createIntent({ ...base, delivery_mode: 'share' });
const sharePay = await pay(r.body.intent_id);
await complete(sharePay.body.payment_id);
let st = await status(sharePay.body.payment_id);
check('after payment: Ready to Share', st.body.delivery_status === 'ready_to_share', JSON.stringify(st.body));
const { data: shareInst } = await supabaseAdmin.from('gift_instances').select('id, secure_token, revealed_at').eq('payment_id', sharePay.body.payment_id).single();
check('nothing is claimed as sent or opened yet (revealed_at empty)', shareInst.revealed_at === null);
await call('GET', `/api/lg/reveal/${shareInst.secure_token}/teaser`);
const { data: afterTeaser } = await supabaseAdmin.from('gift_instances').select('revealed_at').eq('id', shareInst.id).single();
check('only looking at the closed card does not count as opened', afterTeaser.revealed_at === null);
await call('GET', `/api/lg/reveal/${shareInst.secure_token}`);
await new Promise((res) => setTimeout(res, 800));
const { data: afterOpen } = await supabaseAdmin.from('gift_instances').select('revealed_at').eq('id', shareInst.id).single();
check('the recipient opening the gift records Gift Opened (also for a shared link with no email)', afterOpen.revealed_at !== null);
st = await status(sharePay.body.payment_id);
check('the buyer now sees Gift Opened', st.body.delivery_status === 'gift_opened', JSON.stringify(st.body));

console.log('\n-- Scheduled email --');
const when = new Date(Date.now() + 5 * 24 * 3600e3).toISOString();
r = await createIntent({ ...base, delivery_mode: 'scheduled', recipient_email: RECIPIENT, scheduled_at: when });
const schedPay = await pay(r.body.intent_id, { recipient_email_confirm: RECIPIENT }); // email delivery needs the typed-twice confirmation
await complete(schedPay.body.payment_id);
st = await status(schedPay.body.payment_id);
check('after payment: Scheduled', st.body.delivery_status === 'scheduled', JSON.stringify(st.body));
const { data: schedInst } = await supabaseAdmin.from('gift_instances').select('id').eq('payment_id', schedPay.body.payment_id).single();

console.log('\n-- Admin deliveries monitor --');
check('no token: 401', (await call('GET', '/api/admin/lg/deliveries')).status === 401);
check('an unknown view is refused (400)', (await adminGet('/api/admin/lg/deliveries?view=nope')).status === 400);
r = await adminGet('/api/admin/lg/deliveries?view=upcoming');
check('upcoming lists the scheduled gift with its time and Scheduled status', r.status === 200 && r.body.deliveries.some((d) => d.id === schedInst.id && d.delivery_status === 'scheduled' && d.overdue === false), JSON.stringify(r.body).slice(0, 300));
check('the summary counts are numbers', ['upcoming', 'overdue', 'failed', 'cancelled_30d'].every((k) => Number.isInteger(r.body.summary[k])), JSON.stringify(r.body.summary));
check('upcoming is ordered by due time, soonest first', r.body.deliveries.every((d, i, a) => i === 0 || Date.parse(a[i - 1].scheduled_at) <= Date.parse(d.scheduled_at)));

await supabaseAdmin.from('gift_instances').update({ scheduled_at: new Date(Date.now() - 40 * 60 * 1000).toISOString() }).eq('id', schedInst.id);
r = await adminGet('/api/admin/lg/deliveries?view=overdue');
check('a delivery 40 minutes past its time shows as overdue (the job is not picking it up)', r.body.deliveries.some((d) => d.id === schedInst.id && d.overdue === true), JSON.stringify(r.body.summary));
check('the overdue count in the summary includes it', r.body.summary.overdue >= 1);

await supabaseAdmin.from('gift_instances').update({ schedule_cancelled_at: new Date().toISOString() }).eq('id', schedInst.id);
r = await adminGet('/api/admin/lg/deliveries?view=cancelled');
check('a cancelled delivery appears in the cancelled view with the Cancelled status', r.body.deliveries.some((d) => d.id === schedInst.id && d.delivery_status === 'cancelled'));
check('... and no longer in upcoming', !(await adminGet('/api/admin/lg/deliveries?view=upcoming')).body.deliveries.some((d) => d.id === schedInst.id));

await supabaseAdmin.from('gift_instances').update({ schedule_cancelled_at: null, status: 'delivery_failed', delivery_last_error: 'Mailbox full (test)' }).eq('id', schedInst.id);
r = await adminGet('/api/admin/lg/deliveries?view=failed');
check('a failed delivery appears with its error and Delivery Failed status', r.body.deliveries.some((d) => d.id === schedInst.id && d.delivery_status === 'delivery_failed' && d.delivery_last_error === 'Mailbox full (test)'));
r = await adminGet('/api/admin/lg/deliveries?view=recent');
check('the recent view lists recent gifts with their delivery status', r.status === 200 && r.body.deliveries.length > 0 && r.body.deliveries.every((d) => 'delivery_status' in d));
check('the provider message id never leaves the server', r.body.deliveries.every((d) => !('recipient_email_message_id' in d)));

console.log('\n-- Admin gift detail --');
r = await adminGet(`/api/admin/lg/instances/${schedInst.id}`);
check('detail carries the delivery status and a schedule history list', r.status === 200 && r.body.delivery_status === 'delivery_failed' && Array.isArray(r.body.schedule_history), JSON.stringify(r.body).slice(0, 200));
r = await adminGet('/api/admin/lg/instances?is_gift=true');
check('the instance list carries a delivery status per gift', r.status === 200 && r.body.instances.length > 0 && r.body.instances.every((i) => 'delivery_status' in i));

// Leave nothing in the admin Attention feed / delivery job: park the test scheduled gift as a cancelled (never-sent) delivery.
await supabaseAdmin.from('gift_instances').update({ status: 'scheduled', delivery_last_error: null, scheduled_at: new Date(Date.now() + 90 * 24 * 3600e3).toISOString(), schedule_cancelled_at: new Date().toISOString() }).eq('id', schedInst.id);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
