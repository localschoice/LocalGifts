/**
 * scripts/verify-sales.mjs — TASK 13 real end-to-end verification.
 *
 * Mirrors this app's own src/services/api.ts:salesApi exactly (can't import
 * it directly — it uses the `@/` path alias, which only resolves inside
 * Next's own build, not a plain Node script) — same endpoint paths, same
 * body shapes, same `Idempotency-Key` header convention — then drives them
 * through the real running backend. Same "no browser-automation tool
 * available" posture as TASK 10/11's verify-*.mjs scripts: this verifies
 * the real mechanism every Sales page/hook depends on, not a literal
 * click-through of the React UI.
 *
 * Creates its own fresh test partner/location/instances via the service
 * role key (same convention TASK 11's verify-gifts.mjs already uses for
 * direct DB work) rather than reusing another script's hardcoded
 * credentials, since those aren't retrievable from a fresh process.
 *
 * Usage: node scripts/verify-sales.mjs
 * Requires: BACKEND dev server running on NEXT_PUBLIC_API_URL (3001).
 */
import { readFileSync } from 'fs';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

const RUN_ID = Date.now();
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const supabaseAnon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Exact copy of src/services/api.ts:idempotencyHeaders() — the real header
// name (`Idempotency-Key`) every idempotency-gated salesApi call sends.
function idempotencyHeaders() {
  return { 'Idempotency-Key': crypto.randomUUID() };
}

async function createOwnerAndPartner() {
  const email = `delivered+lg-sales-verify-owner-${RUN_ID}@resend.dev`;
  const password = `VerifyTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: 'Sales Verify Owner' },
  });
  if (authErr) throw new Error(`createOwnerAndPartner: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: auth.user.id, name: 'Sales Verify Owner', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: auth.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] LG Sales Frontend Verify ${RUN_ID}`,
      email,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: auth.user.id,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`createOwnerAndPartner partner: ${partnerErr.message}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`createOwnerAndPartner sign-in: ${signInErr.message}`);

  return { profileId: auth.user.id, partner, headers: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createStaff(partnerId) {
  const email = `delivered+lg-sales-verify-staff-${RUN_ID}@resend.dev`;
  const password = `VerifyTest!${RUN_ID}`;
  const { data: auth } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Sales Verify Staff' } });
  await supabaseAdmin.from('profiles').insert({ id: auth.user.id, name: 'Sales Verify Staff', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: auth.user.id, role: 'partner' });
  await supabaseAdmin.from('partner_members').insert({
    partner_id: partnerId, profile_id: auth.user.id, name: 'Sales Verify Staff', email,
    base_role: 'staff', permission_templates: ['lg_gift_manager'], status: 'active',
  });
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email, password });
  return { headers: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Sales Frontend Verify Location ${RUN_ID}`,
      slug: `lg-sales-frontend-verify-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.',
      description_en: 'Test location.',
      address: 'Test Street 1',
      active: true,
      partner_id: partnerId,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (error) throw new Error(`createLocation: ${error.message}`);
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'regular', status: 'active', price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });
  return location;
}

async function createGiftTemplate(locationId, type) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: locationId, type,
      title_nl: `[SMOKE TEST] ${type}`, title_en: `[SMOKE TEST] ${type}`,
      category: 'eat_drink', price_cents: 100, value_cents: type === 'value' ? 500 : null,
      status: 'published',
    })
    .select()
    .single();
  if (error) throw new Error(`createGiftTemplate: ${error.message}`);
  return gift;
}

async function createInstance(locationId, giftId, type, status, suffix) {
  const priceCents = 500;
  const { data: payment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: `tr_verifysales_${suffix}_${RUN_ID}`,
      product: 'lg_gift', customer_email: `delivered+lg-sales-verify-buyer-${RUN_ID}@resend.dev`,
      customer_name: 'Verify Buyer', pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(),
      amount_cents: priceCents, original_amount: priceCents / 100, discount_amount: 0,
      status: status === 'refunded' ? 'refunded' : 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (paymentErr) throw new Error(`createInstance(${suffix}) payment: ${paymentErr.message}`);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: giftId, location_id: locationId, type, is_gift: true,
      buyer_email: `delivered+lg-sales-verify-buyer-${RUN_ID}@resend.dev`, buyer_name: 'Verify Buyer',
      recipient_name: 'Verify Recipient', recipient_email: `delivered+lg-sales-verify-recipient-${suffix}-${RUN_ID}@resend.dev`,
      value_cents: type === 'value' ? priceCents : null, balance_cents: type === 'value' ? priceCents : null,
      price_paid_cents: priceCents, status, payment_id: payment.id,
      ...(status === 'refunded' ? { refunded_amount_cents: priceCents, refunded_at: new Date().toISOString() } : {}),
    })
    .select()
    .single();
  if (instErr) throw new Error(`createInstance(${suffix}) instance: ${instErr.message}`);
  return instance;
}

async function main() {
  console.log('\n🧪  TASK 13 — Real Sales Pages End-to-End Verification\n');

  const owner = await createOwnerAndPartner();
  const location = await createLocation(owner.partner.id);
  const staff = await createStaff(owner.partner.id);
  console.log(`  Created owner/partner: ${owner.partner.id}, location: ${location.id}`);

  const valueGift = await createGiftTemplate(location.id, 'value');
  const offerGift = await createGiftTemplate(location.id, 'offer');
  const activeInstance = await createInstance(location.id, valueGift.id, 'value', 'active', 'active');
  const deliveryFailedInstance = await createInstance(location.id, valueGift.id, 'value', 'delivery_failed', 'df');
  const refundedInstance = await createInstance(location.id, valueGift.id, 'value', 'refunded', 'refunded');
  const offerInstance = await createInstance(location.id, offerGift.id, 'offer', 'delivered', 'offer');

  // ── GET /api/business/me — role for the delivery-correction UI gate ───
  console.log('\n── Session/role (useSession) ───────────────────────────');
  const meRes = await axios.get(`${API}/api/business/me`, { headers: owner.headers });
  check('GET /api/business/me returns role=owner', meRes.status === 200 && meRes.data.role === 'owner', JSON.stringify(meRes.data));

  // ── Sales list — exact salesApi.list() call shape ──────────────────────
  console.log('\n── Sales list (useSalesList / salesApi.list) ───────────');
  const listRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/sales`, { headers: owner.headers, params: { filter: 'all', limit: 50 } });
  check('List returns all 4 instances', listRes.status === 200 && listRes.data.total === 4, JSON.stringify(listRes.data.total));
  check('Response has summary.revenue_cents/orders (what SalesPage renders)', typeof listRes.data.summary?.revenue_cents === 'number' && typeof listRes.data.summary?.orders === 'number', JSON.stringify(listRes.data.summary));
  check('Revenue excludes the refunded instance (1500c of 2000c)', listRes.data.summary.revenue_cents === 1500, JSON.stringify(listRes.data.summary));

  const pendingRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/sales`, { headers: owner.headers, params: { filter: 'pending' } });
  check("'pending' filter returns exactly the delivery_failed instance (not an unpaid-payment concept)", pendingRes.data.total === 1 && pendingRes.data.sales[0].id === deliveryFailedInstance.id, JSON.stringify(pendingRes.data));

  // ── Sale Detail — gift-type-aware shape ─────────────────────────────────
  console.log('\n── Sale Detail (useSaleDetail / salesApi.get) ──────────');
  const valueDetailRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/sales/${activeInstance.id}`, { headers: owner.headers });
  check("Value gift detail has 'balance_cents' key (SaleDetailPage's isValue check)", 'balance_cents' in valueDetailRes.data, JSON.stringify(Object.keys(valueDetailRes.data)));

  const offerDetailRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/sales/${offerInstance.id}`, { headers: owner.headers });
  check("Offer gift detail has NO 'balance_cents'/'value_cents' key at all (SaleDetailPage must not render that row)", !('balance_cents' in offerDetailRes.data) && !('value_cents' in offerDetailRes.data), JSON.stringify(Object.keys(offerDetailRes.data)));
  check('Offer detail still includes secure_token for the copy-link action', typeof offerDetailRes.data.secure_token === 'string' && offerDetailRes.data.secure_token.length > 0, offerDetailRes.data.secure_token);

  check('Active instance: refund_eligible=true (Refund button should be enabled)', valueDetailRes.data.refund_eligible === true, JSON.stringify(valueDetailRes.data.refund_eligible));
  const refundedDetailRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/sales/${refundedInstance.id}`, { headers: owner.headers });
  check('Refunded instance: refund_eligible=false with a reason (disabled-button explanation text)', refundedDetailRes.data.refund_eligible === false && refundedDetailRes.data.refund?.state === 'completed', JSON.stringify(refundedDetailRes.data.refund));

  // ── Delivery correction — exact salesApi.correctDelivery() call shape ──
  console.log('\n── Delivery correction (useCorrectDelivery / salesApi.correctDelivery) ─');
  const newEmail = `delivered+lg-sales-verify-corrected-${RUN_ID}@resend.dev`;
  const correctRes = await axios.post(
    `${API}/api/business/locations/${location.id}/lg/sales/${deliveryFailedInstance.id}/correct-delivery`,
    { recipientEmail: newEmail },
    { headers: { ...owner.headers, ...idempotencyHeaders() } }
  );
  check('Correction succeeds via the exact frontend call shape', correctRes.status === 200 && correctRes.data.recipient_email === newEmail, JSON.stringify(correctRes.data));

  const staffCorrectRes = await axios
    .post(
      `${API}/api/business/locations/${location.id}/lg/sales/${activeInstance.id}/correct-delivery`,
      {},
      { headers: { ...staff.headers, ...idempotencyHeaders() } }
    )
    .catch((e) => e.response);
  check('Staff session gets 403 owner_or_manager_only (UI should hide this action for Staff, backend still blocks it)', staffCorrectRes.status === 403 && staffCorrectRes.data.error === 'owner_or_manager_only', JSON.stringify(staffCorrectRes.data));

  // ── Refund — exact salesApi.refund() call shape (TASK 7's endpoint) ────
  console.log('\n── Refund (useRefundSale / salesApi.refund) ────────────');
  // Mollie test-mode refund needs a real mollie_payment_id to succeed
  // against Mollie's own API — this verify script checks the REQUEST shape
  // and the mandatory-reason validation (the frontend-relevant behavior),
  // not the Mollie call itself (already proven live in TASK 7's own smoke
  // test) — a synthetic mollie_payment_id here would 500 at the Mollie
  // call, not at anything this frontend task is responsible for.
  const missingReasonRes = await axios
    .post(`${API}/api/business/locations/${location.id}/lg/instances/${activeInstance.id}/refund`, {}, { headers: { ...owner.headers, ...idempotencyHeaders() } })
    .catch((e) => e.response);
  check('Refund with no reason is rejected (RefundPage must keep the button disabled until reason is filled)', missingReasonRes.status === 400, JSON.stringify(missingReasonRes.data));

  console.log('\n── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed\n`);
  console.log('  Test data created this run (not cleaned up, matching prior precedent):');
  console.log(`    partner: ${owner.partner.id}, location: ${location.id}\n`);

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌  Verification crashed:', err);
  process.exit(1);
});
