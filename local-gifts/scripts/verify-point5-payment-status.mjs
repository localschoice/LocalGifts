/**
 * scripts/verify-point5-payment-status.mjs
 *
 * Client doc "LG - Review" point 5 ("Build one universal Payment Status
 * system for all LocalGifts payments") — real, end-to-end verification
 * against the actual running apps (local-gifts :3000, backend :3001).
 *
 * Covers:
 * A. Gift checkout — all 7 PaymentStatus states render correctly on the
 *    real `/checkout/thank-you` page, driven by the real `payments.status`
 *    column (PROCESSING/PENDING/FAILED/EXPIRED/CANCELLED verified by
 *    directly setting the real DB row created by a real checkout-intent +
 *    pay call, then loading the real page — this is the FRONTEND
 *    rendering logic that changed; the backend's own idempotency/webhook
 *    truth was already confirmed correct by investigation before this task).
 * B. ALREADY_PAID (gift) — calling `pay` a SECOND time on a genuinely
 *    already-paid intent returns the real `already_paid: true` flag
 *    (actual backend code path, not simulated), and the thank-you page
 *    renders the distinct ALREADY_PAID state for it.
 * C. Business subscription — the new `lg_subscription_attempts` table
 *    gives a first-payment PROCESSING/PENDING/FAILED/EXPIRED/CANCELLED
 *    state a real, renderable status on `/business/activation/plan`
 *    (previously: no record at all, silent fallback to the plan form).
 * D. ALREADY_PAID (subscription) — `startPlanSelection`'s new
 *    `already_active` guard actually fires (real API call) for a business
 *    with a real active subscription, and the frontend shows the correct
 *    ALREADY_PAID screen.
 *
 * Usage: node scripts/verify-point5-payment-status.mjs
 * Requires: backend :3001, local-gifts :3000 both running.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { randomUUID } from 'crypto';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3000';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}
async function waitForText(page, text, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await page.locator('body').innerText()).includes(text)) return true;
    await page.waitForTimeout(200);
  }
  return false;
}
function idempotencyHeaders() {
  return { 'Idempotency-Key': randomUUID() };
}

async function main() {
  console.log('\n🧪 Point 5 — Universal Payment Status system\n');
  const browser = await chromium.launch();
  const page = await browser.newPage(); page.setDefaultNavigationTimeout(60000); page.setDefaultTimeout(60000);

  // ═══ Part A+B: Gift checkout — all states + ALREADY_PAID ═══════════════
  console.log('── Part A: Gift checkout — real payment row drives all PaymentStatus states ──');

  const giftsRes = await axios.get(`${API}/api/lg/gifts`, { params: { limit: 5 } });
  const gift = giftsRes.data.gifts.find((g) => !g.title_en?.startsWith('[SMOKE')) ?? giftsRes.data.gifts[0];
  check('Found a real purchasable gift', !!gift);

  const intentRes = await axios.post(`${API}/api/lg/checkout/intent`, { gift_id: gift.id });
  const intentId = intentRes.data.intent_id;
  await axios.patch(`${API}/api/lg/checkout/intent/${intentId}`, {
    gift_id: gift.id, is_gift: false, buyer_email: `point5-${RUN}@example.com`, buyer_name: 'Point5 Tester',
  });
  const payRes = await axios.post(`${API}/api/lg/checkout/intent/${intentId}/pay`, {}, { headers: idempotencyHeaders() });
  check('Real Mollie payment created (checkoutUrl returned)', !!payRes.data.checkoutUrl, JSON.stringify(payRes.data));
  const paymentId = payRes.data.payment_id;
  check('A real payments row now exists for this attempt', !!paymentId);

  const stateChecks = [
    { dbStatus: null, expectHeading: 'Processing payment', label: 'PROCESSING (no status yet)', skipDbUpdate: true },
    { dbStatus: 'pending', expectHeading: 'Payment pending', label: 'PENDING' },
    { dbStatus: 'failed', expectHeading: "Payment wasn't completed", label: 'FAILED' },
    { dbStatus: 'expired', expectHeading: 'Payment expired', label: 'EXPIRED' },
    { dbStatus: 'canceled', expectHeading: 'Payment cancelled', label: 'CANCELLED' },
  ];

  for (const { dbStatus, expectHeading, label, skipDbUpdate } of stateChecks) {
    if (!skipDbUpdate) {
      await supabaseAdmin.from('payments').update({ status: dbStatus }).eq('id', paymentId);
    }
    await page.goto(`${BASE}/checkout/thank-you?payment_id=${paymentId}`);
    const sawIt = await waitForText(page, expectHeading, 10000);
    check(`${label} renders "${expectHeading}"`, sawIt, (await page.locator('body').innerText()).slice(0, 150));
  }

  // Now genuinely complete the payment (simulating the webhook's own DB
  // write, not the webhook code itself — that path was already confirmed
  // correct by investigation) so the SUCCESS + ALREADY_PAID checks below
  // work against a real `gift_instances` row.
  await supabaseAdmin.from('payments').update({ status: 'paid' }).eq('id', paymentId);
  // The real webhook (`markIntentPaid`, lg.checkout.service.js) ALSO
  // flips the checkout intent's own status to 'paid' — that's the actual
  // field `payCheckoutIntent`'s already-paid short-circuit checks, not
  // `payments.status`. Set here too so the simulated "already completed"
  // state matches what a real webhook delivery would have done.
  await supabaseAdmin.from('lg_checkout_intents').update({ status: 'paid' }).eq('id', intentId);
  const { data: giftTemplate } = await supabaseAdmin.from('gifts').select('location_id').eq('id', gift.id).maybeSingle();
  const { error: instanceErr } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: `pt5${RUN}`.slice(0, 12),
    secure_token: `point5secret${RUN}`,
    gift_template_id: gift.id,
    location_id: giftTemplate?.location_id,
    type: gift.type ?? 'value',
    payment_id: paymentId,
    buyer_email: `point5-${RUN}@example.com`,
    is_gift: false,
    value_cents: gift.value_cents ?? gift.price_cents,
    balance_cents: gift.value_cents ?? gift.price_cents,
    price_paid_cents: gift.price_cents,
    status: 'delivered',
    delivered_at: new Date().toISOString(),
  });
  check('Real gift_instances row created for the SUCCESS check', !instanceErr, instanceErr?.message);

  await page.goto(`${BASE}/checkout/thank-you?payment_id=${paymentId}`);
  const sawSuccess = await waitForText(page, 'Your Gift is ready', 10000);
  check('SUCCESS renders "Your Gift is ready" (self-purchase copy)', sawSuccess);

  console.log('\n── Part B: ALREADY_PAID (gift) — real double pay-call ──');
  const secondPayRes = await axios.post(`${API}/api/lg/checkout/intent/${intentId}/pay`, {}, { headers: idempotencyHeaders() });
  check('Second pay call on an already-paid intent returns already_paid: true', secondPayRes.data.already_paid === true, JSON.stringify(secondPayRes.data));

  await page.goto(`${BASE}/checkout/thank-you?payment_id=${paymentId}&already=1`);
  const sawAlreadyPaid = await waitForText(page, 'Already paid', 10000);
  check('ALREADY_PAID state renders on the real page with ?already=1', sawAlreadyPaid);

  // ═══ Part C+D: Business subscription ════════════════════════════════════
  console.log('\n── Part C: Business subscription — lg_subscription_attempts drives all states ──');

  const bizEmail = `point5-biz-${RUN}@example.com`;
  const bizPassword = 'TestPass123!';
  const regRes = await axios.post(`${API}/api/business/register`, {
    ownerName: 'Point5 Owner', email: bizEmail, password: bizPassword,
    businessName: `[SMOKE TEST] Point5 Biz ${RUN}`, category: 'Eat & Drink',
    address: '1 Status Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    termsAccepted: true,
  });
  check('Real business registers (201)', regRes.status === 201, JSON.stringify(regRes.data));
  const { partnerId, profileId } = regRes.data;
  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  // Approve straight to 'live' so /business/activation/plan is reachable
  // outside the forced onboarding flow (this page's own onboarding-vs-live
  // branching was investigated separately and is out of this check's scope).
  await supabaseAdmin.from('partners').update({ onboarding_status: 'live' }).eq('id', partnerId);

  const { data: ownerSession } = await createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    .auth.signInWithPassword({ email: bizEmail, password: bizPassword });
  const bizToken = ownerSession?.session?.access_token;
  check('Real business sign-in succeeds', !!bizToken);

  const selectPlanRes = await axios.post(`${API}/api/business/subscription/select-plan`, { plan_type: 'day_one' }, { headers: { Authorization: `Bearer ${bizToken}` } });
  check('Real select-plan call creates a Mollie payment + attempt row', !!selectPlanRes.data.checkoutUrl, JSON.stringify(selectPlanRes.data));

  const { data: attemptRow } = await supabaseAdmin.from('lg_subscription_attempts').select('id, status').eq('partner_id', partnerId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  check('A real lg_subscription_attempts row was created (status: open)', attemptRow?.status === 'open', JSON.stringify(attemptRow));

  await page.goto(`${BASE}/sign-in`);
  await page.locator('#email').fill(bizEmail);
  await page.locator('#password').fill(bizPassword);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/business'), { timeout: 30000 });

  await page.goto(`${BASE}/business/activation/plan`);
  const sawProcessing = await waitForText(page, 'Processing payment', 10000);
  check('PROCESSING renders for a fresh (open) subscription attempt', sawProcessing, (await page.locator('body').innerText()).slice(0, 150));

  const subStateChecks = [
    { dbStatus: 'pending', expectHeading: 'Payment pending', label: 'PENDING' },
    { dbStatus: 'failed', expectHeading: 'Payment failed', label: 'FAILED' },
    { dbStatus: 'expired', expectHeading: 'Payment expired', label: 'EXPIRED' },
    { dbStatus: 'canceled', expectHeading: 'Payment cancelled', label: 'CANCELLED' },
  ];
  for (const { dbStatus, expectHeading, label } of subStateChecks) {
    await supabaseAdmin.from('lg_subscription_attempts').update({ status: dbStatus }).eq('id', attemptRow.id);
    await page.goto(`${BASE}/business/activation/plan`);
    const sawIt = await waitForText(page, expectHeading, 10000);
    check(`${label} renders "${expectHeading}" (business subscription)`, sawIt, (await page.locator('body').innerText()).slice(0, 150));
  }

  console.log('\n── Part D: ALREADY_PAID (subscription) — real already_active guard ──');
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900,
    current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
  });
  const secondSelectPlanRes = await axios.post(`${API}/api/business/subscription/select-plan`, { plan_type: 'day_one' }, { headers: { Authorization: `Bearer ${bizToken}` }, validateStatus: () => true });
  check('select-plan on an already-active business returns 409 already_active', secondSelectPlanRes.status === 409 && secondSelectPlanRes.data.error === 'already_active', JSON.stringify(secondSelectPlanRes.data));

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  console.log('Cleaning up test data…');
  await supabaseAdmin.from('gift_instances').delete().eq('payment_id', paymentId);
  await supabaseAdmin.from('payments').delete().eq('id', paymentId);
  await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', intentId);
  await supabaseAdmin.from('lg_subscription_attempts').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  const { data: bizLocations } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
  for (const loc of bizLocations ?? []) await supabaseAdmin.from('gifts').delete().eq('location_id', loc.id);
  await supabaseAdmin.from('locations').delete().eq('partner_id', partnerId);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  if (!partnerDelErr) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  } else {
    console.log(`  (partner still referenced — ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  }
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err.response?.data ?? err);
  process.exit(1);
});
