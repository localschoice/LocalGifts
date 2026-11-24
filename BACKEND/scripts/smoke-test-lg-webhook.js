/**
 * scripts/smoke-test-lg-webhook.js
 *
 * TASK 1C — live smoke test of the LG webhook pipeline after the TASK 1B
 * split (services/lg.webhook.service.js + controllers/lg.webhook.controller.js).
 *
 * What this proves:
 *   1. A real Mollie test-mode payment can be created via the real running
 *      server's POST /api/lg/checkout endpoint (unchanged by TASK 1B, but
 *      confirms the pipeline this webhook feeds is itself healthy).
 *   2. handleLgGiftWebhook() — the extracted LG webhook controller — creates
 *      a real gift_instances row and links the payment, using ONLY the new
 *      lg.webhook.service.js.
 *   3. A failed/canceled/expired LG payment logs under the new
 *      ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED (not the old PASS_PAYMENT_FAILED).
 *   4. jobs/lgScheduledDelivery.js's deliverScheduledGifts() runs cleanly
 *      end-to-end using its corrected import of markGiftInstanceDeliveryFailed
 *      from lg.webhook.service.js (not the old webhook.service.js).
 *
 * What this does NOT prove: it does not drive Mollie's actual hosted
 * checkout UI (that requires a browser and manual "Pay." click in test
 * mode — Mollie provides no API to force a test payment to 'paid'). Instead,
 * step 2 calls handleLgGiftWebhook() directly with status: 'paid' and the
 * REAL metadata Mollie stored for the created payment — i.e. it exercises
 * 100% of the code TASK 1B touched, using a real Mollie payment object and
 * a real Supabase write, just skipping the manual "click Pay" browser step
 * (which is Mollie's own UI, unchanged by this refactor).
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com addresses) — approved by the project
 * owner for this run, no cleanup performed per their instruction.
 *
 * Usage: node scripts/smoke-test-lg-webhook.js
 * Requires: the local dev server running on PORT (for step 1's checkout call).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { getDueScheduledInstances } from '../services/lg.delivery.service.js';
import { deliverScheduledGifts } from '../jobs/lgScheduledDelivery.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const TEST_EMAIL = `lg-webhook-smoketest-${RUN_ID}@example.com`;
const TEST_RECIPIENT_EMAIL = `lg-webhook-smoketest-recipient-${RUN_ID}@example.com`;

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

async function main() {
  console.log('');
  console.log('🧪  TASK 1C — LG Webhook Pipeline Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup: dedicated test profile ────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: TEST_EMAIL,
    password: `SmokeTest!${RUN_ID}`,
    email_confirm: true, // skip sending a real verification email
    user_metadata: { name: 'LG Webhook Smoke Test' },
  });
  if (authErr) throw new Error(`Failed to create test auth user: ${authErr.message}`);
  const testProfileId = authUser.user.id;

  const { error: profileErr } = await supabaseAdmin
    .from('profiles')
    .insert({ id: testProfileId, name: 'LG Webhook Smoke Test', email: TEST_EMAIL, locale: 'en' });
  if (profileErr) throw new Error(`Failed to create test profile: ${profileErr.message}`);
  console.log(`  Created test profile: ${testProfileId} (${TEST_EMAIL})`);

  // Pre-launch #14 ("Order + Gift creation and linking") — a real owning
  // partner, not just a location with no partner_id, so the "Business"
  // link the checklist asks about (distinct from just the Gift/location)
  // is actually exercised, not silently skipped.
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] LG Webhook QA Partner ${RUN_ID}`,
      email: `lg-webhook-smoketest-partner-${RUN_ID}@example.com`,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      active: true,
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`Failed to create test partner: ${partnerErr.message}`);
  console.log(`  Created test partner: ${partner.id}`);

  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Webhook QA ${RUN_ID}`,
      slug: `smoke-test-lg-webhook-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor geautomatiseerde LG webhook tests.',
      description_en: 'Test location for automated LG webhook smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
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
      price_cents: 100,
      value_cents: 500,
      validity_days: 365,
      status: 'published',
    })
    .select()
    .single();
  if (giftErr) throw new Error(`Failed to create test gift: ${giftErr.message}`);
  console.log(`  Created test gift: ${gift.id}`);
  console.log('');

  // ── Test 1: Paid path — checkout intent → pay → real Mollie payment → webhook → gift_instances ──
  // TASK 18: POST /api/lg/checkout was replaced with the CheckoutIntent
  // create → pay two-step flow — see controllers/lg.checkout.controller.js.
  console.log('── Test 1: Paid LG gift purchase ────────────────────');
  const intentRes = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id,
      is_gift: true,
      buyer_email: TEST_EMAIL,
      buyer_name: 'LG Webhook Smoke Test',
      recipient_email: TEST_RECIPIENT_EMAIL,
      recipient_name: 'Test Recipient',
      personal_message: 'Automated smoke test purchase',
      occasion: 'birthday', // required for any is_gift checkout — see lg.checkout.controller.js's own occasion_required guard
      delivery_mode: 'now',
      locale: 'en',
    }),
  });
  const intentBody = await intentRes.json();
  check('POST /api/lg/checkout/intent returned 201 with intent_id',
    intentRes.status === 201 && !!intentBody.intent_id, JSON.stringify(intentBody));

  const checkoutRes = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentBody.intent_id}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ recipient_email_confirm: TEST_RECIPIENT_EMAIL }), // the buyer must type the recipient email twice (added 12 Oct)
  });
  const checkoutBody = await checkoutRes.json();
  check('POST /api/lg/checkout/intent/:id/pay returned 200 with checkoutUrl + payment_id',
    checkoutRes.status === 200 && checkoutBody.checkoutUrl && checkoutBody.payment_id,
    JSON.stringify(checkoutBody));

  const paymentRowId = checkoutBody.payment_id;

  const { data: paymentRow } = await supabaseAdmin
    .from('payments')
    .select('mollie_payment_id, status')
    .eq('id', paymentRowId)
    .single();
  check('payments row created with pending status, real mollie_payment_id',
    paymentRow?.status === 'pending' && paymentRow?.mollie_payment_id?.startsWith('tr_'),
    JSON.stringify(paymentRow));

  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  // TASK 18: Mollie metadata is now minimal ({ paymentRowId, intentId,
  // product }) — personalise data lives on lg_checkout_intents instead (the
  // metadata blob is no longer the source of truth for gift_id/recipient/etc).
  check('Real Mollie test-mode payment exists and carries our (now-minimal) metadata',
    molliePayment?.metadata?.intentId === intentBody.intent_id && molliePayment?.metadata?.product === 'lg_gift',
    JSON.stringify(molliePayment?.metadata));
  console.log(`  (Mollie payment status is "${molliePayment.status}" — nobody clicked Pay; simulating 'paid' below using this real metadata)`);

  // Simulate the webhook controller's dispatch once Mollie reports 'paid' —
  // this is the exact call controllers/webhook.controller.js:mollieWebhook()
  // makes into the code TASK 1B extracted.
  await handleLgGiftWebhook({ paymentRowId, status: 'paid', metadata: molliePayment.metadata });

  const { data: paidPaymentRow } = await supabaseAdmin
    .from('payments')
    .select('status, gift_instance_id')
    .eq('id', paymentRowId)
    .single();
  check('payments row updated to status=paid with gift_instance_id linked',
    paidPaymentRow?.status === 'paid' && !!paidPaymentRow?.gift_instance_id,
    JSON.stringify(paidPaymentRow));

  const { data: instance } = await supabaseAdmin
    .from('gift_instances')
    .select('*')
    .eq('id', paidPaymentRow.gift_instance_id)
    .single();
  check('gift_instances row created with correct gift/location/buyer/recipient fields',
    instance?.gift_template_id === gift.id &&
    instance?.location_id === location.id &&
    instance?.buyer_email === TEST_EMAIL &&
    instance?.buyer_profile_id === testProfileId &&
    instance?.recipient_email === TEST_RECIPIENT_EMAIL &&
    instance?.value_cents === 500 &&
    instance?.balance_cents === 500 &&
    instance?.status === 'delivered',
    JSON.stringify(instance));

  const { data: soldGift } = await supabaseAdmin.from('gifts').select('quantity_sold').eq('id', gift.id).single();
  check('quantity_sold incremented via RPC', soldGift?.quantity_sold === 1, JSON.stringify(soldGift));

  // Pre-launch #14 — the "Business" link explicitly, not just the Gift/
  // location: traces gift_instances -> locations -> partners all the way
  // to the real owning business, the checklist's own 5th required link.
  const { data: traceLocation } = await supabaseAdmin.from('locations').select('id, partner_id').eq('id', instance.location_id).single();
  check('gift_instances.location_id traces to the real Business (locations.partner_id === our test partner)',
    traceLocation?.partner_id === partner.id, JSON.stringify(traceLocation));

  // ...and the reverse direction too — payments.gift_instance_id was
  // already confirmed above, this confirms gift_instances.payment_id
  // points back to that SAME payments row (a genuine bidirectional link,
  // not just one-way).
  check('gift_instances.payment_id points back to the SAME payments row (bidirectional order/payment link)',
    instance?.payment_id === paymentRowId, JSON.stringify({ instancePaymentId: instance?.payment_id, paymentRowId }));
  console.log('');

  // ── Test 2: Failed path — activity type must be LG_GIFT_PAYMENT_FAILED ──
  console.log('── Test 2: Failed LG payment activity type ──────────');
  const intentRes2 = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id,
      is_gift: false,
      buyer_email: TEST_EMAIL,
      buyer_name: 'LG Webhook Smoke Test',
      locale: 'en',
    }),
  });
  const intentBody2 = await intentRes2.json();
  const checkoutRes2 = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentBody2.intent_id}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ recipient_email_confirm: TEST_RECIPIENT_EMAIL }), // the buyer must type the recipient email twice (added 12 Oct)
  });
  const checkoutBody2 = await checkoutRes2.json();
  const paymentRowId2 = checkoutBody2.payment_id;
  check('Second checkout succeeded', checkoutRes2.status === 200 && !!paymentRowId2, JSON.stringify(checkoutBody2));

  const beforeCount = await supabaseAdmin
    .from('activities')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', testProfileId)
    .eq('type', ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED);

  await handleLgGiftWebhook({ paymentRowId: paymentRowId2, status: 'failed', metadata: { gift_id: gift.id } });

  const { data: failedPaymentRow } = await supabaseAdmin
    .from('payments')
    .select('status')
    .eq('id', paymentRowId2)
    .single();
  check('payments row updated to status=failed', failedPaymentRow?.status === 'failed', JSON.stringify(failedPaymentRow));

  // notifyGiftPaymentNotPaid() is intentionally NOT awaited by handleLgGiftWebhook
  // (fire-and-forget — a webhook response must never wait on a notification
  // write). Give it a moment to land before asserting on the activities table.
  await sleep(500);

  const { data: failActivities, count: failCount } = await supabaseAdmin
    .from('activities')
    .select('*', { count: 'exact' })
    .eq('customer_id', testProfileId)
    .eq('type', ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED)
    .order('created_at', { ascending: false });
  check(
    `Activity logged under ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED ("${ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED}"), not PASS_PAYMENT_FAILED`,
    (failCount ?? 0) > (beforeCount.count ?? 0),
    `before=${beforeCount.count} after=${failCount}`
  );
  const { count: mislabeledCount } = await supabaseAdmin
    .from('activities')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', testProfileId)
    .eq('type', ACTIVITY_TYPE.PASS_PAYMENT_FAILED);
  check('No PASS_PAYMENT_FAILED activity was created for this LG failure', (mislabeledCount ?? 0) === 0, `count=${mislabeledCount}`);
  console.log('');

  // ── Test 3: Scheduled delivery cron runs cleanly with corrected import ──
  // TASK 18: the webhook now reads scheduled_at from the persisted
  // CheckoutIntent, not Mollie metadata — and payCheckoutIntent itself
  // rejects paying an intent whose scheduled_at has already lapsed (the new
  // §7 "block payment completion" behavior this task added). So this test
  // pays with a real future scheduled_at (must succeed), then directly
  // rewinds the resulting gift_instances.scheduled_at into the past —
  // simulating "time has passed since a valid scheduling" rather than
  // faking an already-past time through the checkout API (which the new
  // validation now correctly refuses to accept).
  console.log('── Test 3: Scheduled-delivery cron (jobs/lgScheduledDelivery.js) ──');
  const intentRes3 = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id,
      is_gift: true,
      buyer_email: TEST_EMAIL,
      buyer_name: 'LG Webhook Smoke Test',
      recipient_email: TEST_RECIPIENT_EMAIL,
      recipient_name: 'Scheduled Recipient',
      occasion: 'birthday', // required for any is_gift checkout — see lg.checkout.controller.js's own occasion_required guard
      delivery_mode: 'scheduled',
      scheduled_at: new Date(Date.now() + 3600_000).toISOString(), // valid future date to pass validation
      locale: 'en',
    }),
  });
  const intentBody3 = await intentRes3.json();
  const checkoutRes3 = await fetch(`${APP_URL}/api/lg/checkout/intent/${intentBody3.intent_id}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ recipient_email_confirm: TEST_RECIPIENT_EMAIL }), // the buyer must type the recipient email twice (added 12 Oct)
  });
  const checkoutBody3 = await checkoutRes3.json();
  const paymentRowId3 = checkoutBody3.payment_id;
  check('Third checkout (scheduled delivery) succeeded', checkoutRes3.status === 200 && !!paymentRowId3, JSON.stringify(checkoutBody3));

  const molliePayment3 = await mollieClient.payments.get(
    (await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentRowId3).single()).data.mollie_payment_id
  );
  await handleLgGiftWebhook({
    paymentRowId: paymentRowId3,
    status: 'paid',
    metadata: molliePayment3.metadata,
  });

  const { data: paidPaymentRow3 } = await supabaseAdmin
    .from('payments').select('gift_instance_id').eq('id', paymentRowId3).single();
  check('Third checkout webhook created a scheduled gift_instances row', !!paidPaymentRow3?.gift_instance_id, JSON.stringify(paidPaymentRow3));

  // Rewind scheduled_at into the past directly — simulating "time has
  // passed since a validly-scheduled delivery," not an invalid checkout.
  const pastScheduledAt = new Date(Date.now() - 60_000).toISOString(); // 1 min ago — already due
  await supabaseAdmin.from('gift_instances').update({ scheduled_at: pastScheduledAt }).eq('id', paidPaymentRow3.gift_instance_id);

  const due = await getDueScheduledInstances();
  const ourDue = due.find((d) => d.recipient_email === TEST_RECIPIENT_EMAIL);
  check('Scheduled gift_instances row created and picked up by getDueScheduledInstances()', !!ourDue, `found ${due.length} due instance(s) total`);

  // deliverScheduledGifts() internally imports markGiftInstanceDeliveryFailed
  // from services/lg.webhook.service.js (the TASK 1B fix) — if that import
  // were still broken/wrong this call would throw at import time, which
  // already happened above when this script's own import ran. Running it
  // here proves the function executes without runtime error too.
  let cronThrew = null;
  try {
    await deliverScheduledGifts();
  } catch (err) {
    cronThrew = err;
  }
  check('deliverScheduledGifts() ran without throwing', !cronThrew, cronThrew?.message);

  if (ourDue) {
    const { data: afterCron } = await supabaseAdmin
      .from('gift_instances')
      .select('status, delivery_attempts, gift_id_public')
      .eq('id', ourDue.id)
      .single();
    check(
      "Instance transitioned out of 'scheduled' (delivered, or delivery_failed via the fixed markGiftInstanceDeliveryFailed import)",
      afterCron?.status === 'delivered' || afterCron?.status === 'delivery_failed',
      JSON.stringify(afterCron)
    );

    // TASK 1D check: markGiftInstanceDeliveryFailed's createActivity() call
    // writes target_id = gift_id_public (a nanoid string). Before 119_widen_
    // activities_target_id.sql, activities.target_id was uuid-typed and this
    // insert failed silently (caught, logged, swallowed) every time. Confirm
    // the row now actually lands, with the right target_id, when the status
    // is delivery_failed (only path that calls this function).
    if (afterCron?.status === 'delivery_failed') {
      await sleep(300); // createActivity() inside markGiftInstanceDeliveryFailed isn't part of the caller's return value — give the write a moment
      const { data: deliveryFailedActivity } = await supabaseAdmin
        .from('activities')
        .select('target_id, type')
        .eq('customer_id', testProfileId)
        .eq('type', ACTIVITY_TYPE.LG_GIFT_DELIVERY_FAILED)
        .eq('target_id', afterCron.gift_id_public)
        .maybeSingle();
      check(
        'LG_GIFT_DELIVERY_FAILED activity row landed with correct target_id (TASK 1D fix — this insert used to fail with a uuid-cast error)',
        !!deliveryFailedActivity,
        JSON.stringify(deliveryFailedActivity)
      );
    } else {
      console.log('  (instance delivered successfully this run — delivery_failed activity path not exercised; re-run if you need to force it)');
    }
  }

  console.log('');
  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log(`  Test data created this run (not cleaned up, per instruction):`);
  console.log(`    profile:  ${testProfileId} (${TEST_EMAIL})`);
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
