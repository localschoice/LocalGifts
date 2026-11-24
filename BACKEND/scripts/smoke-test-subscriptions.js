/**
 * scripts/smoke-test-subscriptions.js
 *
 * Phase 2, TASK 3 — live smoke test of the Subscriptions & Billing system.
 *
 * What this proves, end-to-end against the real running server, a real
 * Mollie test-mode customer/payment, and real Supabase writes (same
 * pattern as scripts/smoke-test-lg-webhook.js and
 * scripts/smoke-test-business-capabilities.js):
 *   1. requireActiveSubscription blocks gift-management routes for a
 *      business that has Gifts capability but no subscription — proving
 *      it's a genuinely independent gate from Task 2's capability check.
 *   2. POST /api/business/subscription/select-plan creates a real Mollie
 *      customer + a real Mollie test-mode payment, tagged
 *      kind: 'lg_subscription' in its metadata (the architecture doc's
 *      "unambiguously identifiable as LG" requirement).
 *   3. Simulating the webhook's 'paid' dispatch (same honest-disclosure
 *      pattern as TASK 1C — driving Mollie's hosted checkout UI needs a
 *      browser and isn't automatable) activates the subscription and
 *      records a paid invoice, which then unblocks the previously-blocked
 *      route.
 *   4. A simulated recurring charge success extends current_period_end by
 *      a year and records another invoice; a simulated recurring failure
 *      sets status=past_due WITHOUT cutting access (the deliberate
 *      divergence from LC's immediate-invalidate pattern).
 *   5. Cancellation sets cancel_at_period_end but access remains true
 *      until current_period_end passes ("cancel = don't renew").
 *   6. Admin can view the subscription + invoice history read-only.
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for TASK 1C/1D/TASK 2.
 *
 * Usage: node scripts/smoke-test-subscriptions.js
 * Requires: the local dev server running on PORT.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import mollieClient from '../lib/mollie.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const OWNER_EMAIL = `subscription-smoketest-owner-${RUN_ID}@example.com`;
const OWNER_PASSWORD = `SmokeTest!${RUN_ID}`;
const ADMIN_EMAIL = `subscription-smoketest-admin-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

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

async function main() {
  console.log('');
  console.log('🧪  TASK 3 — Subscriptions & Billing Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const { data: ownerAuth, error: ownerAuthErr } = await supabaseAdmin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
    user_metadata: { name: 'Subscription Smoke Test Owner' },
  });
  if (ownerAuthErr) throw new Error(`Failed to create test owner: ${ownerAuthErr.message}`);
  const ownerProfileId = ownerAuth.user.id;

  await supabaseAdmin.from('profiles').insert({ id: ownerProfileId, name: 'Subscription Smoke Test Owner', email: OWNER_EMAIL, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerProfileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Subscription QA ${RUN_ID}`,
      email: OWNER_EMAIL,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: ownerProfileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`Failed to create test partner: ${partnerErr.message}`);
  console.log(`  Created test partner: ${partner.id}`);

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Subscription QA Location ${RUN_ID}`,
      slug: `smoke-test-subscription-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor subscription tests.',
      description_en: 'Test location for subscription smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);
  console.log(`  Created test location: ${location.id}`);

  // Pre-enable the Gifts CAPABILITY directly (Task 2's system, already
  // proven) so this smoke test isolates and proves the NEW subscription
  // gate specifically, rather than re-testing Task 2's gate again.
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  console.log('  Pre-enabled gifts capability directly (isolating the subscription gate under test)');

  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  console.log(`  Created test admin: ${adminUser.id}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  if (signInErr) throw new Error(`Owner sign-in failed: ${signInErr.message}`);
  const ownerAuthHeader = { Authorization: `Bearer ${session.session.access_token}` };
  console.log('');

  // ── Test 1: Capability ON, subscription MISSING → still blocked ─────
  console.log('── Test 1: Active capability alone is not enough ────');

  const noSubRes = await fetch(`${APP_URL}/api/business/subscription`, { headers: ownerAuthHeader });
  const noSubBody = await noSubRes.json();
  check('GET /api/business/subscription returns null for a business that never subscribed', noSubRes.status === 200 && noSubBody.subscription === null, JSON.stringify(noSubBody));

  const blockedRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: 'x', title_en: 'x', category: 'eat_drink', price_cents: 100, value_cents: 100 }),
  });
  const blockedBody = await blockedRes.json();
  check(
    'POST .../lg/gifts is blocked with subscription_inactive (403) even though gifts capability is ON',
    blockedRes.status === 403 && blockedBody?.error === 'subscription_inactive',
    JSON.stringify(blockedBody)
  );
  console.log('');

  // ── Test 2: Select a plan — real Mollie customer + payment, LG-tagged ──
  console.log('── Test 2: Plan selection creates a real, LG-tagged Mollie payment ──');

  const selectRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_type: 'day_one' }),
  });
  const selectBody = await selectRes.json();
  check('POST /api/business/subscription/select-plan returns a checkoutUrl', selectRes.status === 200 && !!selectBody.checkoutUrl, JSON.stringify(selectBody));

  // Recover the real Mollie payment Mollie just created, straight from
  // Mollie's own API, to prove the metadata tagging is real and correct —
  // the architecture doc's "unambiguously identifiable as LG" requirement.
  const recentPayments = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = recentPayments.find((p) => p.metadata?.partnerId === partner.id);
  check('A real Mollie test-mode payment exists, tagged kind=lg_subscription with our partnerId/planType/priceCents', !!ourPayment && ourPayment.metadata.kind === 'lg_subscription' && ourPayment.metadata.planType === 'day_one' && ourPayment.metadata.priceCents === 9900, JSON.stringify(ourPayment?.metadata));
  console.log(`  (Mollie payment status is "${ourPayment?.status}" — nobody clicked Pay; simulating 'paid' below using this real metadata, same disclosed limitation as TASK 1C)`);
  console.log('');

  // ── Test 3: Simulate the 'paid' webhook — activates the subscription ──
  console.log('── Test 3: First payment activates the subscription ─');

  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  const { data: subRow } = await supabaseAdmin.from('lg_subscriptions').select('*').eq('partner_id', partner.id).single();
  check(
    'lg_subscriptions row created: status=active, plan_type=day_one, price_cents=9900, current_period_end ~1yr out',
    subRow?.status === 'active' && subRow?.plan_type === 'day_one' && subRow?.price_cents === 9900 && !!subRow?.current_period_end,
    JSON.stringify(subRow)
  );
  console.log(`  (Mollie subscription creation will likely fail here — no real completed payment/mandate exists on Mollie's side to attach a recurring Subscription to. This is expected and handled non-fatally, same disclosed limitation as above; see console output above this line for the [lg.subscription.webhook] log)`);

  const { data: firstInvoice } = await supabaseAdmin.from('lg_billing_invoices').select('*').eq('subscription_id', subRow.id).eq('status', 'paid').maybeSingle();
  check('First invoice recorded as paid, amount_cents=9900', firstInvoice?.amount_cents === 9900, JSON.stringify(firstInvoice));

  const subApiRes = await fetch(`${APP_URL}/api/business/subscription`, { headers: ownerAuthHeader });
  const subApiBody = await subApiRes.json();
  check('GET /api/business/subscription now reports access_active=true', subApiBody?.subscription?.access_active === true, JSON.stringify(subApiBody));

  const allowedRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    // value_cents must be one of the fixed voucher denominations
    // (constants/localgifts.js:VALUE_GIFT_DENOMINATIONS_CENTS — pre-launch
    // 50-point check #15 fix) — was 500 (not a real tier), which this exact
    // check started correctly rejecting once that validation shipped.
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: 1000 }),
  });
  check('POST .../lg/gifts now succeeds (201) — capability AND subscription both pass', allowedRes.status === 201, `status=${allowedRes.status}`);
  console.log('');

  // ── Test 4: Recurring charge success extends the period ──────────────
  console.log('── Test 4: Recurring charge success extends current_period_end ──');

  const periodBefore = subRow.current_period_end;
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: { kind: 'lg_subscription', subscriptionId: subRow.id }, molliePaymentId: 'tr_simulated_recurring_success' });

  const { data: afterRecurringPaid } = await supabaseAdmin.from('lg_subscriptions').select('current_period_end, status').eq('id', subRow.id).single();
  check(
    'current_period_end extended by ~1 year, status stays active',
    new Date(afterRecurringPaid.current_period_end) > new Date(periodBefore) && afterRecurringPaid.status === 'active',
    JSON.stringify(afterRecurringPaid)
  );

  const { count: paidInvoiceCount } = await supabaseAdmin.from('lg_billing_invoices').select('id', { count: 'exact', head: true }).eq('subscription_id', subRow.id).eq('status', 'paid');
  check('A second paid invoice was recorded for the recurring charge', paidInvoiceCount === 2, `count=${paidInvoiceCount}`);
  console.log('');

  // ── Test 5: Recurring charge failure → past_due, access retained ─────
  console.log('── Test 5: Recurring charge failure → past_due, NOT cut off ──');

  await handleLgSubscriptionWebhook({ status: 'failed', metadata: { kind: 'lg_subscription', subscriptionId: subRow.id }, molliePaymentId: 'tr_simulated_recurring_failure' });

  const { data: afterFailed } = await supabaseAdmin.from('lg_subscriptions').select('status').eq('id', subRow.id).single();
  check('Status is now past_due', afterFailed.status === 'past_due', JSON.stringify(afterFailed));

  const stillAllowedRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, { headers: ownerAuthHeader });
  check('Gift-management route is STILL reachable while past_due (grace period, not immediate cutoff)', stillAllowedRes.status === 200, `status=${stillAllowedRes.status}`);

  const { count: failedInvoiceCount } = await supabaseAdmin.from('lg_billing_invoices').select('id', { count: 'exact', head: true }).eq('subscription_id', subRow.id).eq('status', 'failed');
  check('Failed invoice recorded for the failed recurring charge', failedInvoiceCount === 1, `count=${failedInvoiceCount}`);
  console.log('');

  // ── Test 6: Cancellation — don't renew, don't cut off immediately ────
  console.log('── Test 6: Cancel = don\'t renew, access continues ──────');

  const cancelRes = await fetch(`${APP_URL}/api/business/subscription/cancel`, { method: 'POST', headers: ownerAuthHeader });
  const cancelBody = await cancelRes.json();
  check(
    'POST /api/business/subscription/cancel sets status=cancelled, cancel_at_period_end=true',
    cancelRes.status === 200 && cancelBody?.subscription?.status === 'cancelled' && cancelBody?.subscription?.cancel_at_period_end === true,
    JSON.stringify(cancelBody)
  );
  check(
    'access_active is STILL true immediately after cancelling (current_period_end is ~2 years out from the two extensions above)',
    cancelBody?.subscription?.access_active === true,
    JSON.stringify(cancelBody?.subscription)
  );

  const afterCancelRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, { headers: ownerAuthHeader });
  check('Gift-management route is STILL reachable right after cancelling (period not yet ended)', afterCancelRes.status === 200, `status=${afterCancelRes.status}`);
  console.log('');

  // ── Test 7: Invoices + admin visibility ───────────────────────────────
  console.log('── Test 7: Invoice history + admin read-only view ────');

  const invoicesRes = await fetch(`${APP_URL}/api/business/subscription/invoices`, { headers: ownerAuthHeader });
  const invoicesBody = await invoicesRes.json();
  check('GET /api/business/subscription/invoices lists all 3 recorded invoices (1 first + 1 recurring paid + 1 failed)', invoicesRes.status === 200 && invoicesBody.total === 3, JSON.stringify(invoicesBody));

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminLoginBody = await adminLoginRes.json();
  const adminToken = adminLoginBody.token;
  check('Admin login succeeds', adminLoginRes.status === 200 && !!adminToken, JSON.stringify(adminLoginBody));

  const adminSubRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/subscription`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const adminSubBody = await adminSubRes.json();
  check(
    'GET /api/admin/partners/:id/subscription shows status=cancelled + recent_invoices with 3 entries',
    adminSubRes.status === 200 && adminSubBody?.subscription?.status === 'cancelled' && adminSubBody?.recent_invoices?.length === 3,
    JSON.stringify(adminSubBody).slice(0, 300)
  );
  console.log('');

  // ── Test 8: Day One continuity rule (confirmed against source spec §9.1/§14.6) ──
  console.log('── Test 8: Day One continuity — lapsed subscription loses eligibility ──');

  const reDayOneRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_type: 'day_one' }),
  });
  const reDayOneBody = await reDayOneRes.json();
  check(
    'Re-selecting day_one after this (now-cancelled) subscription is rejected with 400',
    reDayOneRes.status === 400,
    JSON.stringify(reDayOneBody)
  );

  const reRegularRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_type: 'regular' }),
  });
  check('Re-selecting regular after a lapse is still allowed (only day_one is restricted)', reRegularRes.status === 200, `status=${reRegularRes.status}`);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    admin:        ${adminUser.id} (${ADMIN_EMAIL})`);
  console.log(`    profile:      ${ownerProfileId} (${OWNER_EMAIL})`);
  console.log(`    partner:      ${partner.id}`);
  console.log(`    location:     ${location.id}`);
  console.log(`    subscription: ${subRow.id}`);
  console.log(`    mollie customer: ${subRow.mollie_customer_id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
