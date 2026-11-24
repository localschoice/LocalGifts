/**
 * scripts/smoke-test-checkout-intent.js
 *
 * TASK 18 — live regression test for the CheckoutIntent flow that replaced
 * the old single-call POST /api/lg/checkout (see docs/LG_USER_GAP_ANALYSIS.md
 * open question #2 and API_DOCS_LG.md §5's "Real behavior change" callout).
 *
 * What this proves, against the real running server + real Mollie test mode:
 *   1. Creating an intent, then changing its personalise mode TWICE via
 *      PATCH, still results in exactly ONE lg_checkout_intents row (not
 *      three) and exactly ZERO Mollie payments created before "pay" is called.
 *   2. Proceeding to pay creates exactly one live Mollie payment for that
 *      intent; retrying the SAME pay call with the SAME Idempotency-Key
 *      returns the identical response (not a second Mollie payment) — the
 *      Idempotency-Key replay layer.
 *   3. Calling pay again with a DIFFERENT Idempotency-Key (but the intent is
 *      still 'pending_payment' with a live Mollie payment) reuses the SAME
 *      Mollie payment/checkoutUrl rather than creating a second one — the
 *      intent-state-reuse layer, independent of the Idempotency-Key layer.
 *   4. A real paid webhook produces exactly one gift_instances row, with
 *      personalise data read from the persisted intent (recipient_name/
 *      email/personal_message/delivery_mode all correct) — not stale/absent.
 *   5. A scheduled intent whose scheduled_at has lapsed by the time "pay" is
 *      called is rejected with 400 scheduled_at_lapsed, not silently accepted.
 *   6. Payment failure still produces ZERO gift_instances rows (PAY-02
 *      regression check) AND reopens the intent back to 'open' so a retry
 *      can reuse it (§8: "retry may reuse the valid CheckoutIntent").
 *   7. An already-'paid' intent's pay endpoint is a safe no-op report, never
 *      a second charge/gift_instances row (PAY-01 regression check).
 *
 * What this does NOT prove: it does not drive Mollie's actual hosted
 * checkout UI (no API exists to force a test payment to 'paid' — same
 * documented limitation as scripts/smoke-test-lg-webhook.js). Steps that
 * need a 'paid' outcome call handleLgGiftWebhook() directly with status:
 * 'paid' and the REAL metadata/intent Mollie/the DB actually holds — i.e.
 * this exercises 100% of the real webhook code path using real Mollie
 * payment objects and real Supabase writes, just skipping the manual
 * "click Pay" browser step.
 *
 * Writes real rows to the connected Supabase project. Uses Resend's
 * delivered@resend.dev test-address convention (never @example.com — that
 * domain is rejected outright by this project's connected email provider),
 * with +tag uniqueness, and "[SMOKE TEST]" labeling throughout. Not cleaned
 * up (matches this project's established convention for LG smoke tests —
 * see scripts/smoke-test-lg-webhook.js's own doc comment).
 *
 * Usage: node scripts/smoke-test-checkout-intent.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const TEST_EMAIL = `delivered+lg-checkout-intent-smoketest-${RUN_ID}@resend.dev`;
const TEST_RECIPIENT_EMAIL = `delivered+lg-checkout-intent-smoketest-recipient-${RUN_ID}@resend.dev`;

let pass = 0;
let fail = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function payIntent(intentId, idempotencyKey) {
  const res = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey ?? crypto.randomUUID() },
  });
  return { status: res.status, body: await res.json() };
}

async function countIntentRows(giftId, buyerEmail) {
  const { count } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('id', { count: 'exact', head: true })
    .eq('gift_template_id', giftId)
    .eq('buyer_email', buyerEmail);
  return count ?? 0;
}

async function countPaymentsForIntent(intentId) {
  const { count } = await supabaseAdmin
    .from('payments')
    .select('id', { count: 'exact', head: true })
    .eq('checkout_intent_id', intentId);
  return count ?? 0;
}

async function main() {
  console.log('');
  console.log('🧪  TASK 18 — CheckoutIntent Flow Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Checkout Intent QA ${RUN_ID}`,
      slug: `smoke-test-lg-checkout-intent-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor geautomatiseerde checkout-intent tests.',
      description_en: 'Test location for automated checkout-intent smoke tests.',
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
      type: 'value',
      title_nl: '[SMOKE TEST] Cadeaukaart',
      title_en: '[SMOKE TEST] Gift card',
      category: 'eat_drink',
      price_cents: 1500,
      value_cents: 1500,
      validity_days: 365,
      status: 'published',
    })
    .select()
    .single();
  if (giftErr) throw new Error(`Failed to create test gift: ${giftErr.message}`);
  console.log(`  Created test gift: ${gift.id} (price_cents=${gift.price_cents})`);
  console.log('');

  // ── Test 1: Create intent, change personalise mode TWICE — one row only ──
  console.log('── Test 1: Personalise-mode changes update ONE intent row ──');
  const create1 = await createIntent({
    gift_id: gift.id,
    is_gift: true,
    buyer_email: TEST_EMAIL,
    buyer_name: 'LG Checkout Intent Smoke Test',
    recipient_email: TEST_RECIPIENT_EMAIL,
    recipient_name: 'Bob Recipient',
    personal_message: 'Original message',
    delivery_mode: 'now',
    locale: 'en',
  });
  check('POST /api/lg/checkout/intent returned 201 with intent_id, status=open',
    create1.status === 201 && !!create1.body.intent_id && create1.body.status === 'open',
    JSON.stringify(create1.body));
  const intentId = create1.body.intent_id;

  // Mode change 1: send later (future date)
  const futureDate = new Date(Date.now() + 3600_000).toISOString();
  const update1 = await updateIntent(intentId, {
    gift_id: gift.id,
    is_gift: true,
    recipient_email: TEST_RECIPIENT_EMAIL,
    recipient_name: 'Bob Recipient',
    personal_message: 'Changed my mind — send later',
    delivery_mode: 'scheduled',
    scheduled_at: futureDate,
  });
  check('PATCH #1 (now → scheduled) returned 200, same intent_id, delivery_mode=scheduled',
    update1.status === 200 && update1.body.intent_id === intentId && update1.body.delivery_mode === 'scheduled',
    JSON.stringify(update1.body));

  // Mode change 2: for myself
  const update2 = await updateIntent(intentId, {
    gift_id: gift.id,
    is_gift: false,
  });
  check('PATCH #2 (scheduled → for myself) returned 200, same intent_id, is_gift=false',
    update2.status === 200 && update2.body.intent_id === intentId && update2.body.is_gift === false,
    JSON.stringify(update2.body));

  const rowCountAfterModeChanges = await countIntentRows(gift.id, TEST_EMAIL);
  check('Exactly ONE lg_checkout_intents row exists after create + 2 PATCH mode changes (not three)',
    rowCountAfterModeChanges === 1, `found ${rowCountAfterModeChanges} row(s)`);

  const paymentsBeforePay = await countPaymentsForIntent(intentId);
  check('Zero payments rows exist before "pay" is ever called', paymentsBeforePay === 0, `found ${paymentsBeforePay}`);
  console.log('');

  // ── Test 2: Pay creates exactly one Mollie payment; exact-key retry replays ──
  console.log('── Test 2: Pay creates ONE Mollie payment; same-key retry replays ──');
  const payKey = crypto.randomUUID();
  const pay1 = await payIntent(intentId, payKey);
  check('First pay call returned 200 with checkoutUrl + payment_id',
    pay1.status === 200 && !!pay1.body.checkoutUrl && !!pay1.body.payment_id, JSON.stringify(pay1.body));

  const paymentsAfterFirstPay = await countPaymentsForIntent(intentId);
  check('Exactly ONE payments row exists for this intent after the first pay call',
    paymentsAfterFirstPay === 1, `found ${paymentsAfterFirstPay}`);

  const pay1Retry = await payIntent(intentId, payKey); // SAME key
  check('Retry with the SAME Idempotency-Key returns the identical response (Idempotency-Key replay)',
    pay1Retry.status === pay1.status &&
    pay1Retry.body.payment_id === pay1.body.payment_id &&
    pay1Retry.body.checkoutUrl === pay1.body.checkoutUrl,
    JSON.stringify({ first: pay1.body, retry: pay1Retry.body }));

  const paymentsAfterRetry = await countPaymentsForIntent(intentId);
  check('STILL exactly ONE payments row after the same-key retry (no second Mollie payment created)',
    paymentsAfterRetry === 1, `found ${paymentsAfterRetry}`);
  console.log('');

  // ── Test 3: DIFFERENT key, same still-open intent — reuses the SAME Mollie payment ──
  console.log('── Test 3: Different Idempotency-Key, same pending intent — reuses existing Mollie payment ──');
  const pay2DifferentKey = await payIntent(intentId, crypto.randomUUID()); // DIFFERENT key
  check('Pay call with a NEW key against a still-pending intent returns 200 with the SAME payment_id (intent-state reuse, not Idempotency-Key replay)',
    pay2DifferentKey.status === 200 && pay2DifferentKey.body.payment_id === pay1.body.payment_id,
    JSON.stringify({ original: pay1.body, secondCall: pay2DifferentKey.body }));

  const paymentsAfterDifferentKeyRetry = await countPaymentsForIntent(intentId);
  check('STILL exactly ONE payments row after a different-key retry against the same pending intent',
    paymentsAfterDifferentKeyRetry === 1, `found ${paymentsAfterDifferentKeyRetry}`);
  console.log('');

  // ── Test 4: Real paid webhook — personalise data read from the intent, not metadata ──
  console.log('── Test 4: Paid webhook reads personalise data from the persisted intent ──');
  const paymentRowId = pay1.body.payment_id;
  const { data: paymentRow } = await supabaseAdmin
    .from('payments')
    .select('mollie_payment_id, checkout_intent_id')
    .eq('id', paymentRowId)
    .single();
  check('payments row is linked to the CheckoutIntent via checkout_intent_id',
    paymentRow?.checkout_intent_id === intentId, JSON.stringify(paymentRow));

  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  check('Real Mollie test-mode payment metadata is minimal (paymentRowId/intentId/product only — no personalise data duplicated)',
    molliePayment?.metadata?.intentId === intentId &&
    molliePayment?.metadata?.product === 'lg_gift' &&
    molliePayment?.metadata?.recipient_email === undefined, // must NOT be present — proves personalise data isn't in metadata anymore
    JSON.stringify(molliePayment?.metadata));

  await handleLgGiftWebhook({ paymentRowId, status: 'paid', metadata: molliePayment.metadata });

  const { data: paidPaymentRow } = await supabaseAdmin
    .from('payments')
    .select('status, gift_instance_id')
    .eq('id', paymentRowId)
    .single();
  check('payments row updated to status=paid with gift_instance_id linked',
    paidPaymentRow?.status === 'paid' && !!paidPaymentRow?.gift_instance_id, JSON.stringify(paidPaymentRow));

  const { data: instance } = await supabaseAdmin
    .from('gift_instances')
    .select('*')
    .eq('id', paidPaymentRow.gift_instance_id)
    .single();
  // update2 above set is_gift=false ("for myself") — so the FINAL persisted
  // intent state (not the original create-time is_gift:true) must be what
  // the instance reflects. This is the actual regression check for the bug:
  // if the old metadata-only design were still active, this would still
  // carry the STALE original personalise data from intent creation.
  check("gift_instances reflects the intent's FINAL state after 2 mode changes (is_gift=false, no recipient) — not the original create-time personalise data",
    instance?.is_gift === false &&
    instance?.recipient_email === null &&
    instance?.buyer_email === TEST_EMAIL &&
    instance?.status === 'delivered',
    JSON.stringify(instance));

  const { data: paidIntent } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('status')
    .eq('id', intentId)
    .single();
  check("Intent status is 'paid' after the webhook", paidIntent?.status === 'paid', JSON.stringify(paidIntent));
  console.log('');

  // ── Test 5: Already-paid intent's pay endpoint is a safe no-op (PAY-01 regression) ──
  console.log('── Test 5: Paying an already-paid intent is a safe no-op ──');
  const gift_instances_count_before = (await supabaseAdmin
    .from('gift_instances').select('id', { count: 'exact', head: true }).eq('payment_id', paymentRowId)).count ?? 0;
  const payAgain = await payIntent(intentId, crypto.randomUUID());
  check("Paying an already-'paid' intent returns 200 { status: 'paid' } — never re-creates a Mollie payment",
    payAgain.status === 200 && payAgain.body.status === 'paid' && payAgain.body.payment_id === paymentRowId,
    JSON.stringify(payAgain.body));
  const gift_instances_count_after = (await supabaseAdmin
    .from('gift_instances').select('id', { count: 'exact', head: true }).eq('payment_id', paymentRowId)).count ?? 0;
  check('gift_instances count for this payment is unchanged (still exactly 1, no duplicate Sale/IssuedGift — PAY-01)',
    gift_instances_count_before === 1 && gift_instances_count_after === 1,
    `before=${gift_instances_count_before} after=${gift_instances_count_after}`);
  console.log('');

  // ── Test 6: Scheduled intent whose time has lapsed by "pay" is rejected ──
  console.log('── Test 6: Lapsed scheduled_at is rejected at pay-commit, not silently accepted ──');
  const create2 = await createIntent({
    gift_id: gift.id,
    is_gift: true,
    buyer_email: TEST_EMAIL,
    buyer_name: 'LG Checkout Intent Smoke Test',
    recipient_email: TEST_RECIPIENT_EMAIL,
    recipient_name: 'Bob Recipient',
    delivery_mode: 'scheduled',
    scheduled_at: new Date(Date.now() + 3600_000).toISOString(), // valid future date to pass create-time validation
    locale: 'en',
  });
  const lapsedIntentId = create2.body.intent_id;
  check('Second intent created with a valid future scheduled_at', create2.status === 201 && !!lapsedIntentId, JSON.stringify(create2.body));

  // Directly rewind the intent's scheduled_at into the past — simulating
  // "customer left the tab open past the chosen time," not an invalid create.
  await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ scheduled_at: new Date(Date.now() - 60_000).toISOString() })
    .eq('id', lapsedIntentId);

  const payLapsed = await payIntent(lapsedIntentId);
  check("Paying an intent with a lapsed scheduled_at is rejected with 400 scheduled_at_lapsed",
    payLapsed.status === 400 && payLapsed.body.error === 'scheduled_at_lapsed', JSON.stringify(payLapsed.body));

  const paymentsForLapsedIntent = await countPaymentsForIntent(lapsedIntentId);
  check('No payments row / Mollie payment was created for the rejected lapsed-schedule pay attempt',
    paymentsForLapsedIntent === 0, `found ${paymentsForLapsedIntent}`);
  console.log('');

  // ── Test 7: Payment failure — zero gift_instances, intent reopens (PAY-02 + reuse) ──
  console.log('── Test 7: Payment failure creates zero gift_instances AND reopens the intent ──');
  const create3 = await createIntent({
    gift_id: gift.id,
    is_gift: false,
    buyer_email: TEST_EMAIL,
    buyer_name: 'LG Checkout Intent Smoke Test',
    locale: 'en',
  });
  const failIntentId = create3.body.intent_id;
  const pay3 = await payIntent(failIntentId);
  check('Third intent paid successfully (real Mollie payment created)', pay3.status === 200 && !!pay3.body.payment_id, JSON.stringify(pay3.body));

  const { data: pendingIntent } = await supabaseAdmin.from('lg_checkout_intents').select('status').eq('id', failIntentId).single();
  check("Intent status is 'pending_payment' right after pay, before any webhook", pendingIntent?.status === 'pending_payment', JSON.stringify(pendingIntent));

  const beforeFailInstanceCount = (await supabaseAdmin
    .from('gift_instances').select('id', { count: 'exact', head: true }).eq('payment_id', pay3.body.payment_id)).count ?? 0;

  await handleLgGiftWebhook({ paymentRowId: pay3.body.payment_id, status: 'failed', metadata: { intentId: failIntentId, product: 'lg_gift' } });

  const afterFailInstanceCount = (await supabaseAdmin
    .from('gift_instances').select('id', { count: 'exact', head: true }).eq('payment_id', pay3.body.payment_id)).count ?? 0;
  check('Zero gift_instances rows exist for the failed payment (PAY-02 regression)',
    beforeFailInstanceCount === 0 && afterFailInstanceCount === 0, `before=${beforeFailInstanceCount} after=${afterFailInstanceCount}`);

  const { data: reopenedIntent } = await supabaseAdmin.from('lg_checkout_intents').select('status').eq('id', failIntentId).single();
  check("Intent reopened to 'open' after the failed payment (§8: retry may reuse the valid CheckoutIntent)",
    reopenedIntent?.status === 'open', JSON.stringify(reopenedIntent));

  // A retry-after-failure pay call must succeed and create a NEW payment
  // attempt against the SAME intent (not a new intent).
  const retryAfterFail = await payIntent(failIntentId);
  check('Retrying pay on the reopened intent succeeds with a new payment attempt',
    retryAfterFail.status === 200 && !!retryAfterFail.body.payment_id && retryAfterFail.body.intent_id === failIntentId,
    JSON.stringify(retryAfterFail.body));
  const rowCountAfterRetry = await countIntentRows(gift.id, TEST_EMAIL); // buyer_email shared with test 1's intent, so just confirm no explosion
  console.log(`  (informational — total intents for this gift+buyer_email now: ${rowCountAfterRetry})`);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log(`  Test data created this run (not cleaned up, per this project's established convention):`);
  console.log(`    location: ${location.id}`);
  console.log(`    gift:     ${gift.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
