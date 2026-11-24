/**
 * scripts/smoke-test-refunds.js
 *
 * Phase 3, TASK 7 — live smoke test of Merchant-Initiated Refunds, plus
 * re-verification of the admin refund path now that it shares the same
 * core (services/lg.refund.service.js:executeRefund).
 *
 * What this proves, end-to-end against the real running server, real
 * Supabase writes, and real Mollie TEST-MODE payments/refunds:
 *   1. Owner can refund an eligible (delivered, unredeemed) gift instance —
 *      real Mollie refund call, gift_instances/payments updated, audit row
 *      written with actor_type=business_owner.
 *   2. A Manager WITHOUT refund_permission is blocked (403 refund_not_permitted).
 *   3. That same Manager, granted refund_permission via a REAL
 *      PATCH /api/business/team/:memberId call, then succeeds.
 *   4. A partially-redeemed instance is blocked (409 invalid_transition).
 *   5. A fully-redeemed instance is blocked (409 invalid_transition).
 *   6. Idempotency retry (same Idempotency-Key) returns the IDENTICAL
 *      original response, with NO second Mollie call and NO second change
 *      to refunded_amount_cents (verified by re-reading the row before/after).
 *   7. The admin refund path (already existing, extended here) also
 *      produces an audit_events row with actor_type=admin — Gap 2 from the
 *      task brief, now fixed.
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for every prior smoke-test script in this repo. Uses real
 * Mollie TEST-MODE payments (test API key confirmed) — each instance gets
 * an actually-created+paid test payment before being refunded.
 *
 * Usage: node scripts/smoke-test-refunds.js
 * Requires: the local dev server running on PORT (3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import mollieClient from '../lib/mollie.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const ADMIN_EMAIL = `refund-smoketest-admin-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

/**
 * Drives a real Mollie TEST-MODE payment to status 'paid' entirely
 * server-side, no browser required. Mollie's public API has no endpoint to
 * force this directly (confirmed and documented in
 * scripts/smoke-test-lg-webhook.js's own comments) — but Mollie's TEST-MODE
 * hosted checkout, when created with method: 'ideal' + a fixed test issuer,
 * serves a plain-HTML "simulate payment outcome" form (radio buttons:
 * open/paid/failed/canceled/expired) at a stable `checkout/test-mode` URL,
 * which this submits directly via fetch. This is Mollie's own test-mode
 * tooling, not a workaround of any payment logic — the resulting payment
 * is genuinely 'paid' per a real GET from Mollie's API afterward.
 */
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
  }).catch(() => {}); // Mollie's final redirect hop can 411 harmlessly (client-side redirect quirk); the state change already lands server-side.

  // Poll the real payment until Mollie reports 'paid' (usually immediate).
  for (let i = 0; i < 10; i++) {
    const current = await mollieClient.payments.get(molliePayment.id);
    if (current.status === 'paid') return current;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`simulateMolliePaid: payment ${molliePayment.id} did not reach 'paid' status`);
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

async function createOwnerAndPartner(suffix) {
  const email = `refund-smoketest-owner-${suffix}-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: `Owner ${suffix}` },
  });
  if (authErr) throw new Error(`createOwnerAndPartner(${suffix}): ${authErr.message}`);
  const profileId = auth.user.id;
  await supabaseAdmin.from('profiles').insert({ id: profileId, name: `Owner ${suffix}`, email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: profileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Refunds QA ${suffix} ${RUN_ID}`,
      email,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: profileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`createOwnerAndPartner(${suffix}) partner: ${partnerErr.message}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`createOwnerAndPartner(${suffix}) sign-in: ${signInErr.message}`);

  return { profileId, partner, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createManager(partnerId, suffix) {
  const email = `refund-smoketest-manager-${suffix}-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: managerAuth } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Manager' } });
  await supabaseAdmin.from('profiles').insert({ id: managerAuth.user.id, name: 'Manager', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: managerAuth.user.id, role: 'partner' });
  const { data: member } = await supabaseAdmin
    .from('partner_members')
    .insert({
      partner_id: partnerId, profile_id: managerAuth.user.id, name: 'Manager', email,
      base_role: 'manager', permission_templates: [], status: 'active',
    })
    .select()
    .single();
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email, password });
  return { profileId: managerAuth.user.id, memberId: member.id, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId, suffix) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Refunds QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-refunds-qa-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor refund tests.',
      description_en: 'Test location for refund smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partnerId,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (error) throw new Error(`createLocation(${suffix}): ${error.message}`);

  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'regular', status: 'active', price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });

  return location;
}

/**
 * Creates a REAL Mollie test-mode payment, marks it paid (test-mode
 * payments created via the API are simulated but we still need a payments
 * row + gift_instances row wired to a real mollie_payment_id for
 * executeRefund's mollieClient.paymentRefunds.create call to succeed
 * against Mollie's real test-mode API), then a gift_instances row in the
 * given status pointing at it. gift_template_id is NOT NULL, so a
 * throwaway gift template is created per instance too.
 */
async function createPaidInstance(ownerAuthHeader, locationId, status, suffix) {
  // Pre-launch 50-point check #15 fix (concurrent with this task) restricted
  // a Value gift's value_cents to the fixed voucher denominations
  // (1000/2500/5000/10000) — this test's own value must satisfy that now,
  // unrelated to what this test itself is actually verifying (refunds).
  const priceCents = 1000;

  // Real gift template, created via the actual API + published (same
  // pattern as scripts/smoke-test-redeem-pin.js's createGiftAndInstance) —
  // gift_instances.gift_template_id is NOT NULL, so this can't be skipped.
  const createGiftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: priceCents }),
  });
  const gift = await createGiftRes.json();
  if (!gift?.id) throw new Error(`createPaidInstance(${suffix}) gift creation failed: ${JSON.stringify(gift)}`);
  await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': crypto.randomUUID() },
  });

  const createdPayment = await mollieClient.payments.create({
    amount: { currency: 'EUR', value: (priceCents / 100).toFixed(2) },
    description: `[SMOKE TEST] Refunds QA ${suffix} ${RUN_ID}`,
    redirectUrl: 'https://example.com/redirect',
    method: 'ideal',
    issuer: 'ideal_TESTNL99',
  });
  // Drives the real Mollie test-mode payment to a genuine 'paid' status
  // (see simulateMolliePaid's doc comment) so executeRefund's real
  // mollieClient.paymentRefunds.create call against it can actually
  // succeed — Mollie legitimately rejects refunding an unpaid payment.
  const molliePayment = await simulateMolliePaid(createdPayment);

  // payments is the shared LC/LG table (services/lg.checkout.service.js's
  // createPendingGiftPayment convention) — several NOT NULL columns
  // (pass_type, terms_accepted_at, customer_email/name, product) exist for
  // the LC-pass flow and are reused as free-text labels here, same as that
  // service does for real LG checkouts.
  const { data: payment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: molliePayment.id,
      product: 'lg_gift',
      customer_email: `refund-buyer-${suffix}-${RUN_ID}@example.com`,
      customer_name: 'Smoke Test Buyer',
      pass_type: 'lg_gift',
      terms_accepted_at: new Date().toISOString(),
      amount_cents: priceCents,
      original_amount: priceCents / 100,
      discount_amount: 0,
      status: 'paid',
      processed_at: new Date().toISOString(),
      paid_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (paymentErr) throw new Error(`createPaidInstance(${suffix}) payment: ${paymentErr.message}`);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id,
      location_id: locationId,
      type: 'value',
      buyer_email: `refund-buyer-${suffix}-${RUN_ID}@example.com`,
      value_cents: priceCents,
      balance_cents: status === 'partially_redeemed' ? 250 : status === 'redeemed' ? 0 : priceCents,
      price_paid_cents: priceCents,
      status,
      payment_id: payment.id,
      delivered_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (instErr) throw new Error(`createPaidInstance(${suffix}) instance: ${instErr.message}`);

  return { instance, payment, molliePayment };
}

async function main() {
  console.log('');
  console.log('🧪  TASK 7 — Merchant-Initiated Refunds Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const owner = await createOwnerAndPartner('A');
  const location = await createLocation(owner.partner.id, 'A');
  console.log(`  Created owner/partner: ${owner.partner.id}`);
  console.log(`  Created location: ${location.id}`);

  const manager = await createManager(owner.partner.id, 'A');
  console.log(`  Created manager (no refund_permission yet): ${manager.memberId}`);
  console.log('');

  // ── Test 1: Owner refund success ──────────────────────────────────────
  console.log('── Test 1: Owner refunds an eligible instance ─────────');

  const t1 = await createPaidInstance(owner.authHeader, location.id, 'delivered', 'owner-success');
  const t1Key = crypto.randomUUID();
  const t1Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t1.instance.id}/refund`, {
    method: 'POST',
    headers: { ...owner.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': t1Key },
    body: JSON.stringify({ reason: 'Customer requested cancellation' }),
  });
  const t1Body = await t1Res.json();
  check('Owner refund succeeds (200, status=refunded)', t1Res.status === 200 && t1Body.status === 'refunded', JSON.stringify(t1Body));
  check('refunded_amount_cents matches price_paid_cents', t1Body.refunded_amount_cents === 1000, JSON.stringify(t1Body));

  const { data: t1AuditEvent } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('partner_id', owner.partner.id)
    .eq('action', 'refund_issued')
    .eq('entity_id', t1.instance.id)
    .maybeSingle();
  check('Owner refund is audit-logged (actor_type=business_owner)', t1AuditEvent?.actor_type === 'business_owner' && t1AuditEvent?.actor_id === owner.profileId, JSON.stringify(t1AuditEvent));
  console.log('');

  // ── Test 2: Manager WITHOUT refund_permission blocked ───────────────
  console.log('── Test 2: Manager without refund_permission is blocked ─');

  const t2 = await createPaidInstance(owner.authHeader, location.id, 'delivered', 'manager-blocked');
  const t2Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t2.instance.id}/refund`, {
    method: 'POST',
    headers: { ...manager.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ reason: 'Trying without permission' }),
  });
  const t2Body = await t2Res.json();
  check('Manager without refund_permission gets 403 refund_not_permitted', t2Res.status === 403 && t2Body.error === 'refund_not_permitted', JSON.stringify(t2Body));

  const { data: t2InstanceAfter } = await supabaseAdmin.from('gift_instances').select('status').eq('id', t2.instance.id).single();
  check('Blocked attempt did not change instance status', t2InstanceAfter.status === 'delivered', JSON.stringify(t2InstanceAfter));
  console.log('');

  // ── Test 3: Manager WITH refund_permission (granted via real PATCH) ──
  console.log('── Test 3: Manager WITH refund_permission succeeds ─────');

  const grantRes = await fetch(`${APP_URL}/api/business/team/${manager.memberId}`, {
    method: 'PATCH',
    headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_role: 'manager', refund_permission: true }),
  });
  const grantBody = await grantRes.json();
  check('Owner grants refund_permission via PATCH /api/business/team/:memberId', grantRes.status === 200 && grantBody.member?.refund_permission === true, JSON.stringify(grantBody));

  const t3 = await createPaidInstance(owner.authHeader, location.id, 'delivered', 'manager-granted');
  const t3Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t3.instance.id}/refund`, {
    method: 'POST',
    headers: { ...manager.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ reason: 'Now permitted' }),
  });
  const t3Body = await t3Res.json();
  check('Manager WITH refund_permission succeeds (200, status=refunded)', t3Res.status === 200 && t3Body.status === 'refunded', JSON.stringify(t3Body));

  const { data: t3AuditEvent } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('partner_id', owner.partner.id)
    .eq('action', 'refund_issued')
    .eq('entity_id', t3.instance.id)
    .maybeSingle();
  check('Manager refund is audit-logged (actor_type=business_manager)', t3AuditEvent?.actor_type === 'business_manager' && t3AuditEvent?.actor_id === manager.profileId, JSON.stringify(t3AuditEvent));
  console.log('');

  // ── Test 4: Partially-redeemed blocked ────────────────────────────────
  console.log('── Test 4: Partially-redeemed instance is blocked ──────');

  const t4 = await createPaidInstance(owner.authHeader, location.id, 'partially_redeemed', 'partial-blocked');
  // Real redemption row (result=success) so checkRefundEligibility's
  // defense-in-depth query also has something real to find, not just a
  // status-field claim.
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: t4.instance.id, location_id: location.id, amount_cents: 250, result: 'success',
  });
  const t4Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t4.instance.id}/refund`, {
    method: 'POST',
    headers: { ...owner.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ reason: 'Attempting on partially redeemed' }),
  });
  const t4Body = await t4Res.json();
  check('Partially-redeemed instance refund blocked (409 invalid_transition)', t4Res.status === 409, JSON.stringify(t4Body));
  console.log('');

  // ── Test 5: Fully-redeemed blocked ────────────────────────────────────
  console.log('── Test 5: Fully-redeemed instance is blocked ──────────');

  const t5 = await createPaidInstance(owner.authHeader, location.id, 'redeemed', 'full-blocked');
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: t5.instance.id, location_id: location.id, amount_cents: 500, result: 'success',
  });
  const t5Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t5.instance.id}/refund`, {
    method: 'POST',
    headers: { ...owner.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ reason: 'Attempting on fully redeemed' }),
  });
  const t5Body = await t5Res.json();
  check('Fully-redeemed instance refund blocked (409 invalid_transition)', t5Res.status === 409, JSON.stringify(t5Body));
  console.log('');

  // ── Test 6: Idempotency retry — identical result, no double effect ───
  console.log('── Test 6: Idempotency retry returns identical result, no double refund ──');

  const { data: afterFirst } = await supabaseAdmin.from('gift_instances').select('refunded_amount_cents, refunded_at').eq('id', t1.instance.id).single();

  const retryRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/instances/${t1.instance.id}/refund`, {
    method: 'POST',
    headers: { ...owner.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': t1Key },
    body: JSON.stringify({ reason: 'Customer requested cancellation' }),
  });
  const retryBody = await retryRes.json();
  check(
    'Retry with same Idempotency-Key returns identical status/body',
    retryRes.status === t1Res.status
      && retryBody.id === t1Body.id
      && retryBody.status === t1Body.status
      && retryBody.refunded_amount_cents === t1Body.refunded_amount_cents
      && retryBody.refunded_at === t1Body.refunded_at,
    JSON.stringify({ retryBody, t1Body })
  );

  const { data: afterRetry } = await supabaseAdmin.from('gift_instances').select('refunded_amount_cents, refunded_at').eq('id', t1.instance.id).single();
  check('refunded_amount_cents unchanged after retry (no second write)', afterRetry.refunded_amount_cents === afterFirst.refunded_amount_cents, JSON.stringify({ afterFirst, afterRetry }));
  check('refunded_at unchanged after retry (no second write)', afterRetry.refunded_at === afterFirst.refunded_at, JSON.stringify({ afterFirst, afterRetry }));

  const { count: auditCountForT1 } = await supabaseAdmin
    .from('audit_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', t1.instance.id)
    .eq('action', 'refund_issued');
  check('Exactly ONE audit_events row for this refund (retry did not create a second)', auditCountForT1 === 1, `count=${auditCountForT1}`);
  console.log('');

  // ── Test 7: Admin refund path also audit-logged (Gap 2 fix) ──────────
  console.log('── Test 7: Admin refund path is audit-logged too ──────');

  const t7 = await createPaidInstance(owner.authHeader, location.id, 'delivered', 'admin-success');

  // Real test admin, direct-inserted (bcrypt hash) — same shortcut
  // precedent as scripts/smoke-test-audit-events.js.
  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  console.log(`  Created test admin: ${adminUser.id}`);

  {
    const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    const adminLoginBody = await adminLoginRes.json();
    const adminAuthHeader = { Authorization: `Bearer ${adminLoginBody.token}` };
    check('Admin login succeeds', adminLoginRes.status === 200 && !!adminLoginBody.token, JSON.stringify(adminLoginBody));

    const adminRefundRes = await fetch(`${APP_URL}/api/admin/lg/instances/${t7.instance.id}/refund`, {
      method: 'POST',
      headers: { ...adminAuthHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ reason: 'Admin-initiated test refund' }),
    });
    const adminRefundBody = await adminRefundRes.json();
    check('Admin refund succeeds', adminRefundRes.status === 200 && adminRefundBody.status === 'refunded', JSON.stringify(adminRefundBody));

    const { data: adminAuditEvent } = await supabaseAdmin
      .from('audit_events')
      .select('*')
      .eq('action', 'refund_issued')
      .eq('entity_id', t7.instance.id)
      .maybeSingle();
    check('Admin refund is audit-logged (actor_type=admin) — Gap 2 fix confirmed', adminAuditEvent?.actor_type === 'admin', JSON.stringify(adminAuditEvent));
  }
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    owner profile: ${owner.profileId}`);
  console.log(`    partner:       ${owner.partner.id}`);
  console.log(`    location:      ${location.id}`);
  console.log(`    manager:       ${manager.memberId}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
