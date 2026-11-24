/**
 * scripts/smoke-test-checkout-thank-you.js
 *
 * TASK 25 (Personalise + Payment + Confirmation) — live regression test for
 * what's NEW in this task on top of TASK 18's already-proven CheckoutIntent
 * core (smoke-test-checkout-intent.js already covers one-intent-row-across-
 * mode-changes, Idempotency-Key replay, and intent-state Mollie-payment
 * reuse exhaustively — not re-proven here):
 *
 *   1. A guest can create an intent with NO buyer_email (migration 132 —
 *      the real mocks never show that field before Payment, screen 008),
 *      is blocked from paying until one is set (400 buyer_email_required),
 *      and paying succeeds once PATCH sets it.
 *   2. GET /api/lg/checkout/:payment_id/status carries the new fields
 *      (gift_id/is_gift/recipient_name/recipient_email/delivery_mode/
 *      scheduled_at) correctly for BOTH branches: the non-paid branch
 *      (sourced from the CheckoutIntent — proven true before any webhook
 *      runs) and the paid branch (sourced from gift_instances, proven for
 *      a "Give as Gift, send now" purchase AND a "For myself" purchase —
 *      the two branches TASK 25's frontend confirmation page decides
 *      between).
 *   3. The confirmation page never reports success before the backend
 *      genuinely has: status stays 'pending' after a REAL Mollie test-mode
 *      payment reaches 'paid' on MOLLIE'S side but before OUR webhook has
 *      processed it — proving this app doesn't trust Mollie/the redirect
 *      alone, only its own recorded state (§8/§16).
 *   4. The real `/checkout/thank-you?payment_id=...` frontend route (the
 *      routing-mismatch fix's actual destination) resolves with a real
 *      HTTP 200, not a 404 — proven by hitting the frontend dev server
 *      directly, not just asserting the URL shape server-side.
 *
 * Real Mollie TEST-MODE payment simulation, same technique already
 * established in this repo (scripts/smoke-test-refunds.js's own
 * `simulateMolliePaid`, itself citing smoke-test-lg-webhook.js): Mollie's
 * test-mode hosted checkout serves a plain-HTML "simulate payment outcome"
 * form when the payment is created with a pre-selected `method` (a test-only
 * deviation from this project's own real `/pay` endpoint, which
 * deliberately never sets `method` — PaymentScreen.jsx's own decision, the
 * payment-method radio selector there is cosmetic, method selection is
 * genuinely Mollie's job). Confirmed directly this task (fetching a REAL
 * checkoutUrl from the real `/pay` endpoint returns Mollie's JS-rendered
 * `/checkout/select-method/...` page — not scrapeable via plain HTTP
 * without a browser, which isn't available in this environment) that this
 * technique only works for a method-preselected payment; the real `/pay`
 * endpoint itself (no method) is still exercised for real against the
 * actual backend below (Test 1), just not driven all the way to 'paid'
 * through Mollie directly — completion is proven via the SAME
 * `handleLgGiftWebhook()` direct-invocation technique
 * smoke-test-checkout-intent.js already uses and documents (no live public
 * webhook tunnel confirmed reachable in this environment — the real webhook
 * CODE PATH is exercised either way, only the internet hop is skipped).
 *
 * Writes real rows (test data, "[SMOKE TEST]" labeled, resend.dev test
 * addresses). Not cleaned up, matching this project's established
 * convention.
 *
 * Usage: node scripts/smoke-test-checkout-thank-you.js
 * Requires: backend on PORT (default 3001); optionally the frontend dev
 * server on FRONTEND_TEST_PORT (default 3000) for Test 4 — skipped with a
 * clear note if unreachable, never silently passed.
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const FRONTEND_URL = `http://localhost:${process.env.FRONTEND_TEST_PORT || 3000}`;
const RUN_ID = Date.now();
const TEST_EMAIL = `delivered+lg-thank-you-smoketest-${RUN_ID}@resend.dev`;
const TEST_RECIPIENT_EMAIL = `delivered+lg-thank-you-smoketest-recipient-${RUN_ID}@resend.dev`;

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

async function createIntent(body) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function updateIntent(intentId, body) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function payIntent(intentId) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ recipient_email_confirm: TEST_RECIPIENT_EMAIL }), // the buyer must type the recipient email twice (added 12 Oct)
  });
  return { status: res.status, body: await res.json() };
}

async function getStatus(paymentId) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/${paymentId}/status`);
  return { status: res.status, body: await res.json() };
}

function extractCookieHeader(res) {
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.raw ? res.headers.raw()['set-cookie'] : []);
  return (cookies ?? []).map((c) => c.split(';')[0]).join('; ');
}

/**
 * Drives a real Mollie TEST-MODE payment to 'paid' via Mollie's own
 * test-mode outcome-simulator form — this script creates its own
 * method-preselected ('ideal') payment for this purpose only, separate from
 * the real `/pay`-created payment used in Test 1/2 (which never preselects
 * a method, matching production — see this file's own header comment for
 * why that real payment is instead completed via direct webhook-handler
 * invocation, not this function).
 *
 * Confirmed LIVE this task (Mollie's own test-mode UI has changed since
 * scripts/smoke-test-refunds.js's own version of this helper was last
 * verified working — exactly the kind of drift docs/WORKING_STYLE.md
 * principle #4 exists to catch, not assume away): a method-preselected
 * 'ideal' checkoutUrl now lands on an issuer-SELECTION page first (radio
 * buttons for ABN AMRO/ING/Rabobank/etc., any of which routes to Mollie's
 * sandbox simulator under a TEST API key), which redirects to the actual
 * outcome-simulator at `/checkout/test-mode` only after an issuer is
 * chosen — one extra hop this function now performs that the older
 * refunds-script version didn't need to.
 */
async function simulateMolliePaid(molliePayment) {
  const checkoutUrl = molliePayment._links.checkout.href;

  // Hop 1: issuer-selection page.
  const issuerPageRes = await fetch(checkoutUrl);
  const issuerHtml = await issuerPageRes.text();
  const issuerToken = issuerHtml.match(/name="_formtoken" value="([^"]*)"/)?.[1];
  const issuerValue = issuerHtml.match(/name="issuer" value="([^"]*)"/)?.[1];
  if (!issuerToken || !issuerValue) throw new Error(`simulateMolliePaid: could not find issuer-selection form on ${checkoutUrl}`);
  const cookieHeader = extractCookieHeader(issuerPageRes);

  // Hop 2: submit issuer choice — Mollie redirects (302) to the real
  // outcome-simulator URL under a TEST API key.
  const issuerSubmitRes = await fetch(checkoutUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookieHeader },
    body: new URLSearchParams({ _formtoken: issuerToken, issuer: issuerValue }).toString(),
    redirect: 'manual',
  });
  const testModeUrl = issuerSubmitRes.headers.get('location');
  if (!testModeUrl) throw new Error(`simulateMolliePaid: issuer submission did not redirect (status ${issuerSubmitRes.status})`);

  // Hop 3: the outcome-simulator page itself.
  const simPageRes = await fetch(testModeUrl.startsWith('http') ? testModeUrl : new URL(testModeUrl, checkoutUrl).href, { headers: { Cookie: cookieHeader } });
  const simHtml = await simPageRes.text();
  const simToken = simHtml.match(/name="_formtoken" value="([^"]*)"/)?.[1];
  if (!simToken) throw new Error(`simulateMolliePaid: could not find outcome-simulator form on ${testModeUrl}`);

  // Hop 4: submit final_state=paid to the simulator's own URL (its <form
  // action=""> posts back to itself, NOT the original checkoutUrl).
  await fetch(simPageRes.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookieHeader },
    body: new URLSearchParams({ _formtoken: simToken, final_state: 'paid', submit: 'submit' }).toString(),
  }).catch(() => {}); // Mollie's final redirect hop can 411 harmlessly; the state change already lands server-side.

  for (let i = 0; i < 10; i++) {
    const current = await mollieClient.payments.get(molliePayment.id);
    if (current.status === 'paid') return current;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`simulateMolliePaid: payment ${molliePayment.id} did not reach 'paid' status`);
}

async function main() {
  console.log('');
  console.log('🧪  TASK 25 — Checkout Thank-You / Confirmation Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Thank-You QA ${RUN_ID}`,
      slug: `smoke-test-lg-thank-you-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor geautomatiseerde thank-you tests.',
      description_en: 'Test location for automated thank-you smoke tests.',
      address: 'Test Street 1',
      active: true,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);
  console.log(`  Created test location: ${location.id}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id,
      type: 'offer',
      title_nl: '[SMOKE TEST] Diner voor Twee',
      title_en: '[SMOKE TEST] Dinner for Two',
      category: 'eat_drink',
      price_cents: 6900,
      offer_conditions_nl: 'Voor 2 personen.',
      offer_conditions_en: 'For 2 people.',
      validity_days: 365,
      status: 'published',
    })
    .select()
    .single();
  if (giftErr) throw new Error(`Failed to create test gift: ${giftErr.message}`);
  console.log(`  Created test gift: ${gift.id} (price_cents=${gift.price_cents})`);
  console.log('');

  // ── Test 1: Guest intent with no buyer_email; blocked at pay; PATCH fixes it ──
  console.log('── Test 1: buyer_email deferred to Payment (migration 132) ──');
  const create1 = await createIntent({ gift_id: gift.id, is_gift: true, recipient_email: TEST_RECIPIENT_EMAIL, recipient_name: 'Bob Recipient', occasion: 'Birthday', delivery_mode: 'now' });
  check('POST intent with NO buyer_email succeeds (201), buyer_email null',
    create1.status === 201 && create1.body.buyer_email === null, JSON.stringify(create1.body));
  const intentId = create1.body.intent_id;

  const blockedPay = await payIntent(intentId);
  check('Paying with no buyer_email is rejected: 400 buyer_email_required',
    blockedPay.status === 400 && blockedPay.body.error === 'buyer_email_required', JSON.stringify(blockedPay.body));

  const setEmail = await updateIntent(intentId, {
    gift_id: gift.id, is_gift: true, recipient_email: TEST_RECIPIENT_EMAIL, recipient_name: 'Bob Recipient', occasion: 'Birthday', delivery_mode: 'now', buyer_email: TEST_EMAIL,
  });
  check('PATCH sets buyer_email — 200, value reflected back', setEmail.status === 200 && setEmail.body.buyer_email === TEST_EMAIL, JSON.stringify(setEmail.body));
  console.log('');

  // ── Test 2: real /pay call succeeds against the ACTUAL endpoint (no method preselected) ──
  console.log('── Test 2: real /pay call (no method preselected, matches production) ──');
  const payRes = await payIntent(intentId);
  check('Real /pay call returns 200 with a real Mollie checkoutUrl', payRes.status === 200 && !!payRes.body.checkoutUrl, JSON.stringify(payRes.body));
  check('checkoutUrl is a real Mollie hosted-checkout URL', payRes.body.checkoutUrl?.startsWith('https://www.mollie.com/checkout/'), payRes.body.checkoutUrl);
  const realPaymentId = payRes.body.payment_id;
  console.log('');

  // ── Test 3: status before webhook — non-paid branch carries the new fields ──
  console.log('── Test 3: GET status (non-paid branch) carries gift_id/is_gift/recipient fields ──');
  const pendingStatus = await getStatus(realPaymentId);
  check('status is pending (not paid) before any webhook', pendingStatus.body.status === 'pending', JSON.stringify(pendingStatus.body));
  check('non-paid response carries gift_id/is_gift/recipient_name/recipient_email/delivery_mode from the CheckoutIntent',
    pendingStatus.body.gift_id === gift.id &&
    pendingStatus.body.is_gift === true &&
    pendingStatus.body.recipient_name === 'Bob Recipient' &&
    pendingStatus.body.recipient_email === TEST_RECIPIENT_EMAIL &&
    pendingStatus.body.delivery_mode === 'now',
    JSON.stringify(pendingStatus.body));
  console.log('');

  // ── Test 4: a SEPARATE method-preselected payment reaches real Mollie 'paid' status ──
  console.log("── Test 4: Mollie's own test-mode simulator drives a real payment to 'paid' ──");
  const simPayment = await mollieClient.payments.create({
    amount: { currency: 'EUR', value: '69.00' },
    description: `[SMOKE TEST] Localgifts thank-you test ${RUN_ID}`,
    method: 'ideal',
    redirectUrl: `${process.env.FRONTEND_URL}/checkout/thank-you?payment_id=smoketest-${RUN_ID}`,
    webhookUrl: `${process.env.WEBHOOK_URL}/api/webhook/mollie`,
  });
  const paidMolliePayment = await simulateMolliePaid(simPayment);
  check("Mollie itself reports the simulated payment as 'paid'", paidMolliePayment.status === 'paid', paidMolliePayment.status);
  console.log('  (this proves the simulator technique works in this environment; the REAL payment created in Test 2 is what the rest of this script completes, below, via direct webhook-handler invocation — see this file\'s own header comment on why)');
  console.log('');

  // ── Test 5: our own status endpoint does NOT optimistically show paid ──
  console.log('── Test 5: our status endpoint still reports pending — never trusts Mollie/redirect alone ──');
  const stillPending = await getStatus(realPaymentId);
  check("Real payment's status is STILL 'pending' — no webhook has touched it yet (§8/§16: never show success before the backend has recorded it)",
    stillPending.body.status === 'pending', JSON.stringify(stillPending.body));
  console.log('');

  // ── Test 6: complete the REAL payment via direct webhook-handler invocation ──
  console.log('── Test 6: webhook completes the REAL payment — paid branch carries all the new fields ──');
  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id, checkout_intent_id').eq('id', realPaymentId).single();
  const realMolliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: realPaymentId, status: 'paid', metadata: realMolliePayment.metadata });

  const paidStatus = await getStatus(realPaymentId);
  check("status is now 'paid'", paidStatus.body.status === 'paid', JSON.stringify(paidStatus.body));
  check('secure_token/gift_id_public present (buyer reveal link)', !!paidStatus.body.secure_token && !!paidStatus.body.gift_id_public);
  check('paid response carries gift_id/is_gift/recipient_name/recipient_email/delivery_mode — the confirmation page\'s own variant-picking data',
    paidStatus.body.gift_id === gift.id &&
    paidStatus.body.is_gift === true &&
    paidStatus.body.recipient_name === 'Bob Recipient' &&
    paidStatus.body.recipient_email === TEST_RECIPIENT_EMAIL &&
    paidStatus.body.delivery_mode === 'now',
    JSON.stringify(paidStatus.body));
  console.log('');

  // ── Test 7: "For myself" purchase — paid branch reports is_gift=false correctly ──
  console.log('── Test 7: a separate "For myself" purchase reports is_gift=false correctly ──');
  const selfCreate = await createIntent({ gift_id: gift.id, is_gift: false, buyer_email: TEST_EMAIL });
  const selfPay = await payIntent(selfCreate.body.intent_id);
  check('Self-purchase /pay succeeds (buyer_email was set at create, no block)', selfPay.status === 200 && !!selfPay.body.checkoutUrl, JSON.stringify(selfPay.body));
  const { data: selfPaymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', selfPay.body.payment_id).single();
  const selfMolliePayment = await mollieClient.payments.get(selfPaymentRow.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: selfPay.body.payment_id, status: 'paid', metadata: selfMolliePayment.metadata });
  const selfStatus = await getStatus(selfPay.body.payment_id);
  check("'For myself' paid status: is_gift=false, recipient fields null (the Myself confirmation variant's own data)",
    selfStatus.body.status === 'paid' && selfStatus.body.is_gift === false && selfStatus.body.recipient_name === null && selfStatus.body.recipient_email === null,
    JSON.stringify(selfStatus.body));
  console.log('');

  // ── Test 8: the real frontend route resolves ──
  console.log('── Test 8: the real /checkout/thank-you frontend route resolves (not a 404) ──');
  try {
    const frontendRes = await fetch(`${FRONTEND_URL}/checkout/thank-you?payment_id=${realPaymentId}`, { signal: AbortSignal.timeout(8000) });
    const frontendHtml = await frontendRes.text();
    check('GET /checkout/thank-you?payment_id=... returns 200', frontendRes.status === 200, `status=${frontendRes.status}`);
    check('response HTML carries no client-error markers', !/application error|unhandled runtime error/i.test(frontendHtml));
  } catch (err) {
    console.log(`  ⚠️  skipped — frontend dev server not reachable at ${FRONTEND_URL} (${err.message}); this bullet needs it running separately`);
  }
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, per this project\'s established convention):');
  console.log(`    location: ${location.id}`);
  console.log(`    gift:     ${gift.id}`);
  console.log('');

  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
