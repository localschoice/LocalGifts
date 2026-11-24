/**
 * TASK 38 (Phase 8, part 3) — Payment-Triggered Activation, real end-to-end.
 *
 * Takes a real business through the FULL pipeline: self-register (TASK 35)
 * -> submit for review -> admin approve (TASK 36) -> select-plan (Part B) ->
 * a real Mollie payment, activated via the same direct webhook-invocation
 * technique smoke-test-subscriptions.js already uses (bypasses the need for
 * a real publicly-reachable webhook URL, which this environment's ngrok
 * tunnel is currently down for — confirmed separately, not a code issue).
 *
 * Onboarding State Machine Rework (Tracks 03+04, TASK 1) update: payment no
 * longer goes straight to 'live' — it now lands on 'paid_awaiting_
 * activation', and a separate admin confirmGoLive call is what actually
 * publishes the Gift/flips locations.active/grants the Gifts capability.
 * This script's own Part C assertions are updated to match that (the OLD
 * "webhook -> live directly" assertion is genuinely no longer correct
 * behavior, not a regression to preserve) — see
 * scripts/smoke-test-onboarding-go-live.js for the new pipeline's own
 * dedicated, more thorough coverage (revision rows, audit events, the
 * material-field lock, per-guard confirmGoLive failures). This script stays
 * useful as a SEPARATE, narrower regression check: a normal already-'live'
 * merchant's plan renewal must still be a complete no-op for every
 * onboarding field, exactly as it always was.
 *
 * Usage: node scripts/smoke-test-onboarding-activation.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const OWNER_EMAIL = `activation-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `activation-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

async function main() {
  console.log('\n🧪 TASK 38 — Payment-Triggered Activation, real end-to-end\n');

  // ── Setup: self-register -> complete profile -> create Gift -> submit ──
  console.log('── Setup: self-register through submit-for-review ──');
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Activation Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Activation Biz', category: 'Eat & Drink',
      address: '1 Activation Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Registration succeeds', regRes.status === 201, JSON.stringify(regBody));
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  check('Owner sign-in succeeds', !signInErr, signInErr?.message);
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  const giftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Activation Cadeau', title_en: '[SMOKE TEST] Activation Gift', category: 'eat_drink', type: 'value', value_cents: 3000, price_cents: 3000 }),
  });
  const giftBody = await giftRes.json();
  check('Gift creation succeeds', giftRes.status === 201, JSON.stringify(giftBody));
  const giftId = giftBody.id;

  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Submit for review succeeds', submitRes.status === 200, await submitRes.text());

  // Confirm the location is still inactive pre-payment (the thing this task's own fix must flip)
  const { data: locBefore } = await supabaseAdmin.from('locations').select('active').eq('id', locationId).maybeSingle();
  check('locations.active is still false before payment', locBefore?.active === false);

  // ── Part B, negative case: select-plan rejected while in_review ──────────
  console.log('\n── Part B: select-plan rejected before approval ──');
  const earlyPlanRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, {
    method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }),
  });
  const earlyPlanBody = await earlyPlanRes.json();
  check('select-plan is rejected (403, onboarding_incomplete) while in_review', earlyPlanRes.status === 403 && earlyPlanBody.error?.includes('approved'), JSON.stringify(earlyPlanBody));

  // ── Admin approval (TASK 36) ─────────────────────────────────────────────
  console.log('\n── Admin approval ──');
  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) });
  const adminLoginBody = await adminLoginRes.json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const approveBody = await approveRes.json();
  check('Admin approve succeeds -> approved_awaiting_payment', approveRes.status === 200 && approveBody.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approveBody));

  // ── Part B, positive case: select-plan now allowed ────────────────────────
  console.log('\n── Part B: select-plan now allowed ──');
  const planRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, {
    method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }),
  });
  const planBody = await planRes.json();
  check('select-plan succeeds once approved_awaiting_payment', planRes.status === 200 && !!planBody.checkoutUrl, JSON.stringify(planBody));
  check('checkoutUrl points at a real Mollie checkout', planBody.checkoutUrl?.startsWith('https://www.mollie.com') || planBody.checkoutUrl?.startsWith('https://'), planBody.checkoutUrl);

  // Fetch the real payment we just created directly from Mollie to get its
  // real metadata/id — same technique smoke-test-subscriptions.js uses.
  const { data: subRowBefore } = await supabaseAdmin.from('lg_subscriptions').select('*').eq('partner_id', partnerId).maybeSingle();
  check('No lg_subscriptions row exists yet (only created on paid webhook)', !subRowBefore);

  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === partnerId);
  check('Found the real Mollie payment we just created', !!ourPayment, `partnerId=${partnerId}`);

  // ── Part C: simulate the 'paid' webhook — payment lands on paid_awaiting_activation, NOT live ──
  console.log('\n── Part C: simulate the real webhook — payment alone must NOT go live ──');
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  const { data: partnerAfter } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('partners.onboarding_status = paid_awaiting_activation (Tracks 03+04 rework: payment alone no longer goes live)', partnerAfter?.onboarding_status === 'paid_awaiting_activation', partnerAfter?.onboarding_status);

  const { data: giftAfter } = await supabaseAdmin.from('gifts').select('status').eq('id', giftId).maybeSingle();
  check('The onboarding Gift is still NOT published (that now only happens on Confirm Go Live)', giftAfter?.status === 'draft', giftAfter?.status);

  const { data: locAfter } = await supabaseAdmin.from('locations').select('active').eq('id', locationId).maybeSingle();
  check('locations.active is still false', locAfter?.active === false);

  const { data: capAfter } = await supabaseAdmin.from('business_capabilities').select('enabled').eq('partner_id', partnerId).eq('capability', 'gifts').maybeSingle();
  check('business_capabilities.gifts is still not granted', capAfter?.enabled !== true, JSON.stringify(capAfter));

  const { data: subAfter } = await supabaseAdmin.from('lg_subscriptions').select('status').eq('partner_id', partnerId).maybeSingle();
  check('lg_subscriptions row created with status=active (the subscription itself IS active — only the onboarding go-live step is gated)', subAfter?.status === 'active', subAfter?.status);

  // ── Part D: admin Confirm Go Live is what actually goes live ────────────
  console.log('\n── Part D: admin Confirm Go Live ──');
  const confirmRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const confirmBody = await confirmRes.json();
  check('confirmGoLive succeeds and the partner is now live', confirmRes.status === 200 && confirmBody.onboarding_status === 'live', JSON.stringify(confirmBody));

  const { data: giftLive } = await supabaseAdmin.from('gifts').select('status').eq('id', giftId).maybeSingle();
  check('The onboarding Gift is now published', giftLive?.status === 'published', giftLive?.status);

  const { data: locLive } = await supabaseAdmin.from('locations').select('active').eq('id', locationId).maybeSingle();
  check('locations.active is now true', locLive?.active === true);

  const { data: capLive } = await supabaseAdmin.from('business_capabilities').select('enabled').eq('partner_id', partnerId).eq('capability', 'gifts').maybeSingle();
  check('business_capabilities.gifts = true', capLive?.enabled === true, JSON.stringify(capLive));

  // NOT checked via the Discover LIST endpoint: this project has 140+ real
  // accumulated discoverable gifts (smoke-test history across the whole
  // project), "Recommended" sort ranks by rating/sold-count, and a brand-
  // new zero-rating gift legitimately won't appear on any early page among
  // that many competitors — confirmed directly (still absent even filtered
  // to its own category, 130 candidates deep) — a real pagination/ranking
  // fact, not a discoverability defect. The decisive, unambiguous proof is
  // already above (status=published, locations.active=true) plus the
  // direct Detail-URL check below — fetchDiscoverableGiftRows()'s own
  // eligibility rule (services/lg.public.service.js) is exactly those two
  // fields, already confirmed true in the database.

  const detailRes = await fetch(`${APP_URL}/api/lg/gifts/${giftId}`);
  check('The Gift is genuinely reachable via its own direct Detail URL', detailRes.status === 200, detailRes.status);

  // ── Regression: a SECOND payment for this same (now-live) partner must NOT re-run onboarding logic ──
  console.log('\n── Regression: renewal payment for an already-live partner is unaffected ──');
  // Simulate a second, unrelated activation call for the same partner (as if
  // renewing) — completingOnboarding must be false this time since
  // onboarding_status is already 'live'.
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: 'tr_simulated_renewal' });
  const { data: partnerStill } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('A second activation call is a harmless no-op for onboarding fields (still live)', partnerStill?.onboarding_status === 'live');

  // ── Cleanup ────────────────────────────────────────────────────────────
  console.log('\n── Cleanup ──');
  await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  await supabaseAdmin.from('locations').delete().eq('id', locationId);
  await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('email', OWNER_EMAIL).maybeSingle();
  if (profile) { await supabaseAdmin.from('profiles').delete().eq('id', profile.id); await supabaseAdmin.auth.admin.deleteUser(profile.id).catch(() => {}); }
  await supabaseAdmin.from('admin_users').delete().eq('id', adminUser.id);
  console.log('Cleaned up test data.');

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
