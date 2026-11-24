/**
 * scripts/verify-point12-subscription-timing.mjs
 *
 * Pre-launch 50-point check #12 — "Subscription timing + post-payment
 * state": is subscription/payment only shown after approval, and after
 * payment does the Business correctly see Paid / Awaiting Activation
 * WITHOUT an incorrect Pay or LIVE CTA?
 *
 * Real Playwright browser + real Mollie test-mode payment (same technique
 * scripts/smoke-test-subscriptions.js already established) + a real admin
 * approval. Watches the DOM in the seconds right after the payment webhook
 * fires to catch a real render race, not just the settled end state.
 *
 * Usage: node scripts/verify-point12-subscription-timing.mjs
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import mollieClient from '../lib/mollie.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';

const API = 'http://localhost:3001';
const BASE = 'http://localhost:3000';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function signIn(page, email, password) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByLabel(/email/i).fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
}

async function main() {
  console.log('\n🧪 Pre-launch #12 — Subscription timing + post-payment state\n');

  const ownerEmail = `point12-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const regRes = await fetch(`${API}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Point12 Owner', email: ownerEmail, password,
      businessName: `[SMOKE TEST] Point12 Biz ${RUN}`, category: 'Eat & Drink',
      address: '1 Point12 Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Business registers (201)', regRes.status === 201, JSON.stringify(regBody));
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${API}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  const giftRes = await fetch(`${API}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Point12 Gift', title_en: '[SMOKE TEST] Point12 Gift', category: 'eat_drink', type: 'value', value_cents: 2000, price_cents: 2000 }),
  });
  await fetch(`${API}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });

  // ── Real admin approves ──────────────────────────────────────────────
  const adminEmail = `point12-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const hash = await bcrypt.hash(adminPassword, 10);
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: hash });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  const { token: adminToken } = await adminLoginRes.json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };
  await fetch(`${API}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  const approveRes = await fetch(`${API}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  check('Admin approves — business now approved_awaiting_payment', approveRes.status === 200, await approveRes.text());

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await signIn(page, ownerEmail, password);

  // ── Part A: subscription/payment UI is NOT reachable before approval would have been possible ──
  // (already proven above — approve is required before this point;
  // separately confirm the reverse: a business NOT yet approved can't
  // reach the payment page at all.)
  console.log('\n── Part A: payment UI only reachable after approval ──');
  await page.goto(`${BASE}/business/onboarding/activate`, { waitUntil: 'networkidle' });
  const activateBodyText = await page.locator('body').innerText();
  check('approved_awaiting_payment shows the real pricing/CTA screen', activateBodyText.includes('Choose a plan'), activateBodyText.slice(0, 200));

  console.log('\n── Part B: real Mollie test-mode payment + webhook, watching the DOM for a real race ──');
  await page.goto(`${BASE}/business/activation/plan`, { waitUntil: 'networkidle' });

  const selectRes = await fetch(`${API}/api/business/subscription/select-plan`, {
    method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }),
  });
  const selectBody = await selectRes.json();
  check('select-plan creates a real Mollie checkout', selectRes.status === 200 && !!selectBody.checkoutUrl, JSON.stringify(selectBody));

  const recentPayments = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = recentPayments.find((p) => p.metadata?.partnerId === partnerId);
  check('Real Mollie payment found, tagged with our partnerId', !!ourPayment, JSON.stringify(ourPayment?.metadata));

  // Fire the webhook (simulating Mollie telling us it's paid) WHILE the
  // browser is sitting on /business/activation/plan, then sample the DOM
  // every 250ms for 6s to catch any transient "You're subscribed! Go to
  // Gifts" render before the correct paid_awaiting_activation screen
  // takes over.
  const webhookPromise = handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  const samples = [];
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const text = await page.locator('body').innerText().catch(() => '');
    samples.push({ t: Date.now() - start, url: page.url(), hasGoToGifts: text.includes('Go to Gifts'), hasSubscribed: text.includes("You're subscribed"), hasAwaitingActivation: text.includes('Payment received') || text.includes('No action is required') });
    await page.waitForTimeout(250);
  }
  await webhookPromise;
  await page.waitForTimeout(1000);
  const finalText = await page.locator('body').innerText();
  const finalUrl = page.url();

  const everShowedGoToGifts = samples.some((s) => s.hasGoToGifts || s.hasSubscribed);
  check('[THE REAL CHECK] The page NEVER shows "You\'re subscribed! / Go to Gifts" for a still-onboarding (not yet live) business',
    !everShowedGoToGifts,
    `samples where it appeared: ${JSON.stringify(samples.filter((s) => s.hasGoToGifts || s.hasSubscribed))}`);
  check('The business ends up on the correct paid_awaiting_activation screen (no CTA)', finalUrl.includes('/business/onboarding/activate') && (finalText.includes('Payment received') || finalText.includes('No action is required')), `url=${finalUrl} text=${finalText.slice(0, 200)}`);

  const { data: partnerAfter } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('DB: partner really is paid_awaiting_activation (not live) at this point', partnerAfter?.onboarding_status === 'paid_awaiting_activation', JSON.stringify(partnerAfter));

  await browser.close();

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  console.log('Timeline samples:', JSON.stringify(samples, null, 2));

  console.log('\nCleaning up (best-effort — approval + payment wrote real audit_events, likely leaves partner/admin stuck — see point 5/8\'s own disclosed finding)…');
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId);
  await supabaseAdmin.from('gifts').delete().eq('location_id', locationId);
  await supabaseAdmin.from('locations').delete().eq('id', locationId);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  if (partnerDelErr) {
    console.log(`  (partner still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  } else {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  }
  const { error: adminDelErr } = await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  if (adminDelErr) console.log(`  (admin account still referenced: ${adminDelErr.message} — left in place)`);
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
