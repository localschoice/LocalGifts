/**
 * scripts/verify-point28-partial-refund.js
 *
 * Pre-launch 50-point check #28 — "Refund execution": can Admin safely
 * perform full OR PARTIAL refunds where applicable?
 *
 * Real gap found & fixed: refund only ever supported the full price paid —
 * no amount parameter existed anywhere in the stack. Fixed
 * (services/lg.refund.service.js:resolveRefundAmount/executeRefund) as a
 * PURE MONEY adjustment (decided with the project owner): a partial refund
 * returns some money to the buyer and records it, without touching the
 * gift's redeemable balance/status — only once the CUMULATIVE refunded
 * amount reaches the full price paid does the instance become terminal
 * (REFUNDED, no longer redeemable/re-refundable).
 *
 * Verifies against a real running server, real Supabase writes, and real
 * Mollie TEST-MODE payments/refunds (same technique as smoke-test-refunds.js).
 *
 * Usage: node scripts/verify-point28-partial-refund.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import mollieClient from '../lib/mollie.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function simulateMolliePaid(molliePayment) {
  const checkoutUrl = molliePayment._links.checkout.href;
  const getRes = await fetch(checkoutUrl);
  const html = await getRes.text();
  const tokenMatch = html.match(/name="_formtoken" value="([^"]*)"/);
  if (!tokenMatch) throw new Error(`simulateMolliePaid: could not find _formtoken on ${checkoutUrl}`);
  const cookies = getRes.headers.raw ? getRes.headers.raw()['set-cookie'] : getRes.headers.get('set-cookie');
  const cookieHeader = Array.isArray(cookies) ? cookies.map((c) => c.split(';')[0]).join('; ') : (cookies ?? '');
  await fetch(checkoutUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookieHeader ? { Cookie: cookieHeader } : {}) },
    body: new URLSearchParams({ _formtoken: tokenMatch[1], final_state: 'paid', submit: 'submit' }).toString(),
  }).catch(() => {});
  for (let i = 0; i < 10; i++) {
    const current = await mollieClient.payments.get(molliePayment.id);
    if (current.status === 'paid') return current;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`simulateMolliePaid: payment ${molliePayment.id} did not reach 'paid' status`);
}

async function createOwnerAndPartner() {
  const email = `point28-owner-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: 'Point28 Owner' },
  });
  if (authErr) throw new Error(`createOwnerAndPartner: ${authErr.message}`);
  const profileId = auth.user.id;
  await supabaseAdmin.from('profiles').insert({ id: profileId, name: 'Point28 Owner', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: profileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point28 Refund QA ${RUN_ID}`, email,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: profileId, active: true, status: 'active',
  }).select().single();
  if (partnerErr) throw new Error(`createOwnerAndPartner partner: ${partnerErr.message}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`createOwnerAndPartner sign-in: ${signInErr.message}`);

  return { profileId, partner, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId) {
  const { data: location, error } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point28 Location ${RUN_ID}`, slug: `smoke-point28-${RUN_ID}`,
    category: 'Bar & Café', description_nl: 't', description_en: 't', address: 'Test Street 1',
    active: true, partner_id: partnerId, scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (error) throw new Error(`createLocation: ${error.message}`);
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'regular', status: 'active', price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 86400000).toISOString(),
  });
  return location;
}

async function createPaidInstance(ownerAuthHeader, locationId, priceCents, tag) {
  const createGiftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: priceCents }),
  });
  const gift = await createGiftRes.json();
  if (!gift?.id) throw new Error(`createPaidInstance(${tag}) gift creation failed: ${JSON.stringify(gift)}`);
  await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift.id}/publish`, {
    method: 'POST', headers: { ...ownerAuthHeader, 'Idempotency-Key': crypto.randomUUID() },
  });

  const createdPayment = await mollieClient.payments.create({
    amount: { currency: 'EUR', value: (priceCents / 100).toFixed(2) },
    description: `[SMOKE TEST] Point28 ${tag} ${RUN_ID}`,
    redirectUrl: 'https://example.com/redirect', method: 'ideal', issuer: 'ideal_TESTNL99',
  });
  const molliePayment = await simulateMolliePaid(createdPayment);

  const { data: payment, error: paymentErr } = await supabaseAdmin.from('payments').insert({
    mollie_payment_id: molliePayment.id, product: 'lg_gift',
    customer_email: `point28-buyer-${tag}-${RUN_ID}@example.com`, customer_name: 'Smoke Test Buyer',
    pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(),
    amount_cents: priceCents, original_amount: priceCents / 100, discount_amount: 0,
    status: 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString(),
  }).select().single();
  if (paymentErr) throw new Error(`createPaidInstance(${tag}) payment: ${paymentErr.message}`);

  const { data: instance, error: instErr } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: locationId, type: 'value',
    buyer_email: `point28-buyer-${tag}-${RUN_ID}@example.com`,
    value_cents: priceCents, balance_cents: priceCents, price_paid_cents: priceCents,
    status: 'delivered', payment_id: payment.id, delivered_at: new Date().toISOString(),
  }).select().single();
  if (instErr) throw new Error(`createPaidInstance(${tag}) instance: ${instErr.message}`);

  return { instance, payment, molliePayment };
}

async function adminLogin() {
  const bcrypt = (await import('bcrypt')).default;
  const email = `point28-admin-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const passwordHash = await bcrypt.hash(password, 10);
  const { data: admin, error: adminErr } = await supabaseAdmin.from('admin_users').insert({
    email, password_hash: passwordHash,
  }).select().single();
  if (adminErr) throw new Error(`adminLogin create: ${adminErr.message}`);
  const loginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginBody = await loginRes.json();
  if (loginRes.status !== 200) throw new Error(`adminLogin failed: ${loginRes.status} ${JSON.stringify(loginBody)}`);
  return { admin, authHeader: { Authorization: `Bearer ${loginBody.token}` } };
}

async function main() {
  console.log('\n🧪 Pre-launch #28 — Refund execution (full + partial)\n');

  const owner = await createOwnerAndPartner();
  const location = await createLocation(owner.partner.id);
  const admin = await adminLogin();

  // ── Case 1: partial refund — pure money, gift stays redeemable ──
  console.log('── Case 1: admin issues a partial refund (€3 of €10 paid) ──');
  const { instance: inst1 } = await createPaidInstance(owner.authHeader, location.id, 1000, 'partial');
  const r1 = await fetch(`${APP_URL}/api/admin/lg/instances/${inst1.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ amount_cents: 300 }),
  });
  const r1Body = await r1.json();
  check('Partial refund (€3 of €10) succeeds (200)', r1.status === 200, JSON.stringify(r1Body));
  check('Status stays non-terminal (gift still redeemable)', r1Body.status === 'delivered', r1Body.status);
  check('refunded_amount_cents reflects the partial amount (300)', r1Body.refunded_amount_cents === 300, JSON.stringify(r1Body));

  const { data: afterR1 } = await supabaseAdmin.from('gift_instances').select('status, balance_cents, refunded_amount_cents').eq('id', inst1.id).single();
  check('Balance is UNTOUCHED by a partial refund (still 1000)', afterR1.balance_cents === 1000, JSON.stringify(afterR1));
  const { data: paymentAfterR1 } = await supabaseAdmin.from('payments').select('status').eq('id', (await supabaseAdmin.from('gift_instances').select('payment_id').eq('id', inst1.id).single()).data.payment_id).single();
  check('Payment status NOT flipped to refunded on a partial refund (still paid)', paymentAfterR1.status === 'paid', paymentAfterR1.status);

  // ── Case 2: a SECOND partial refund tops it up to the full amount ──
  console.log('\n── Case 2: a second partial refund (€7) tops the same instance up to the full €10 ──');
  const r2 = await fetch(`${APP_URL}/api/admin/lg/instances/${inst1.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ amount_cents: 700 }),
  });
  const r2Body = await r2.json();
  check('Second partial refund (€7) succeeds and completes the total', r2.status === 200, JSON.stringify(r2Body));
  check('Cumulative refunded_amount_cents now equals full price (1000)', r2Body.refunded_amount_cents === 1000, JSON.stringify(r2Body));
  check('Status now flips to terminal REFUNDED once cumulative reaches full price', r2Body.status === 'refunded', r2Body.status);

  const r2Retry = await fetch(`${APP_URL}/api/admin/lg/instances/${inst1.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ amount_cents: 100 }),
  });
  check('A further refund attempt after full completion is rejected (409)', r2Retry.status === 409, r2Retry.status);

  // ── Case 3: over-amount partial refund is rejected ──
  console.log('\n── Case 3: requesting a partial amount exceeding the remaining refundable amount is rejected ──');
  const { instance: inst3 } = await createPaidInstance(owner.authHeader, location.id, 1000, 'overamount');
  const r3 = await fetch(`${APP_URL}/api/admin/lg/instances/${inst3.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ amount_cents: 5000 }),
  });
  const r3Body = await r3.json();
  check('amount_cents exceeding remaining refundable amount is rejected (400)', r3.status === 400, JSON.stringify(r3Body));
  const { data: afterR3 } = await supabaseAdmin.from('gift_instances').select('status, refunded_amount_cents').eq('id', inst3.id).single();
  check('Rejected over-amount request left the instance untouched', afterR3.status === 'delivered' && (afterR3.refunded_amount_cents ?? 0) === 0, JSON.stringify(afterR3));

  // ── Case 4: omitting amount_cents still does a full refund (backward compatible) ──
  console.log('\n── Case 4: omitting amount_cents still performs a full refund (backward compatible) ──');
  const { instance: inst4 } = await createPaidInstance(owner.authHeader, location.id, 1000, 'fullnoamount');
  const r4 = await fetch(`${APP_URL}/api/admin/lg/instances/${inst4.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({}),
  });
  const r4Body = await r4.json();
  check('Omitting amount_cents refunds the full price (1000)', r4Body.refunded_amount_cents === 1000, JSON.stringify(r4Body));
  check('Status correctly becomes terminal REFUNDED for a full refund', r4Body.status === 'refunded', r4Body.status);

  // ── Case 5: zero/negative amount rejected ──
  console.log('\n── Case 5: a zero or negative amount is rejected ──');
  const { instance: inst5 } = await createPaidInstance(owner.authHeader, location.id, 1000, 'zeroamount');
  const r5 = await fetch(`${APP_URL}/api/admin/lg/instances/${inst5.id}/refund`, {
    method: 'POST', headers: { ...admin.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ amount_cents: 0 }),
  });
  check('amount_cents: 0 is rejected (400)', r5.status === 400, r5.status);

  console.log(`\n${pass} passed, ${fail} failed\n`);
  console.log(`Test data (not cleaned up per project convention): partner ${owner.partner.id}, location ${location.id}, admin ${admin.admin.id}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
