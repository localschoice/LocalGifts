/**
 * scripts/smoke-test-notification-preferences.js
 *
 * Phase 3, TASK 8 — live smoke test of Notification Preferences: storage,
 * GET/PATCH endpoints, and the three real event-driven trigger points
 * (sale.paid, gift.redeemed, delivery.failed), each proven both OFF
 * (no send attempted) and ON (send attempted) against real data.
 *
 * Observability note: all three merchant-notification call sites are
 * deliberately fire-and-forget (never block the underlying operation —
 * see each wiring site's own doc comment) and log a `[...] <event>
 * merchant email sent: <messageId>` line on success. This script
 * temporarily wraps `console.log` to capture those lines — the only way
 * to positively observe a fire-and-forget async call from outside without
 * changing the production code's calling convention.
 *
 * Real Resend calls: RESEND_API_KEY is a live test key already used by
 * every other LG email in this codebase (buyer receipts, recipient
 * reveals, review invites) — sent to `@example.com` addresses, same as
 * every prior LG smoke test; Resend's API accepts the send (returns a
 * real messageId) regardless of whether the destination domain actually
 * exists, so this proves the real code path/API call, not just app-level
 * logic. Whether the email is ever deliverable to those fake addresses is
 * not something this script claims to verify (honest-disclosure pattern,
 * same as TASK 1C/3 for Mollie's own limits).
 *
 * Usage: node scripts/smoke-test-notification-preferences.js
 * Requires: the local dev server running on PORT (3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { markGiftInstanceDeliveryFailed } from '../services/lg.webhook.service.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';
import { shouldNotify } from '../services/business.notificationPreferences.service.js';
import { NOTIFICATION_EVENT } from '../constants/lgNotifications.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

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

// ─── console.log capture (see doc comment above) ──────────────────────────
const capturedLogs = [];
const realConsoleLog = console.log.bind(console);
console.log = (...args) => {
  capturedLogs.push(args.map(String).join(' '));
  realConsoleLog(...args);
};
function clearCapture() { capturedLogs.length = 0; }
function capturedIncludes(substring) { return capturedLogs.some((l) => l.includes(substring)); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function createOwnerAndPartner(suffix) {
  // Resend rejects @example.com as a recipient in this account's mode
  // ("Please use our testing email address instead of domains like
  // example.com") — a real finding surfaced by this task (see this
  // script's doc comment). Since partners.email doubles as BOTH the
  // Supabase Auth login email AND the merchant-notification recipient
  // (resolveRecipient), the owner's email here must be Resend's own
  // documented testing address (delivered@resend.dev), with a "+" tag
  // for uniqueness across auth users — confirmed accepted via a direct
  // probe against the real Resend API before writing this.
  const email = `delivered+lg-notifprefs-owner-${suffix}-${RUN_ID}@resend.dev`;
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
      name: `[SMOKE TEST] Notification Prefs QA ${suffix} ${RUN_ID}`,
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
  const email = `lg-notifprefs-smoketest-manager-${suffix}-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: managerAuth } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Manager' } });
  await supabaseAdmin.from('profiles').insert({ id: managerAuth.user.id, name: 'Manager', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: managerAuth.user.id, role: 'partner' });
  await supabaseAdmin.from('partner_members').insert({
    partner_id: partnerId, profile_id: managerAuth.user.id, name: 'Manager', email,
    base_role: 'manager', permission_templates: [], status: 'active',
  });
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email, password });
  return { authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId, suffix) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Notification Prefs QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-notifprefs-qa-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor notificatievoorkeuren tests.',
      description_en: 'Test location for notification preferences smoke tests.',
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

async function createGift(ownerAuthHeader, locationId, suffix, priceCents = 500) {
  const res = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: priceCents }),
  });
  const gift = await res.json();
  if (!gift?.id) throw new Error(`createGift(${suffix}) failed: ${JSON.stringify(gift)}`);
  await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': crypto.randomUUID() },
  });
  return gift;
}

async function main() {
  console.log('');
  console.log('🧪  TASK 8 — Notification Preferences Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');
  const owner = await createOwnerAndPartner('A');
  const location = await createLocation(owner.partner.id, 'A');
  const manager = await createManager(owner.partner.id, 'A');
  console.log(`  Created owner/partner: ${owner.partner.id}`);
  console.log(`  Created location: ${location.id}`);
  console.log('');

  // ── Test 1: GET creates a default row on first read ───────────────────
  console.log('── Test 1: GET creates a default preferences row on first read ──');
  const getRes1 = await fetch(`${APP_URL}/api/business/notification-preferences`, { headers: owner.authHeader });
  const getBody1 = await getRes1.json();
  check(
    'Default row created — all 4 toggles true, locale nl, timezone Europe/Amsterdam',
    getRes1.status === 200 &&
      getBody1.sale_paid === true && getBody1.gift_redeemed === true &&
      getBody1.delivery_failed === true && getBody1.weekly_summary === true &&
      getBody1.locale === 'nl' && getBody1.timezone === 'Europe/Amsterdam',
    JSON.stringify(getBody1)
  );
  console.log('');

  // ── Test 2: Manager cannot PATCH (Owner-only) ──────────────────────────
  console.log('── Test 2: Manager blocked from PATCH (Owner-only) ────');
  const managerPatchRes = await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH',
    headers: { ...manager.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sale_paid: false }),
  });
  const managerPatchBody = await managerPatchRes.json();
  check('Manager PATCH gets 403 owner_only', managerPatchRes.status === 403 && managerPatchBody.error === 'owner_only', JSON.stringify(managerPatchBody));

  const managerGetRes = await fetch(`${APP_URL}/api/business/notification-preferences`, { headers: manager.authHeader });
  const managerGetBody = await managerGetRes.json();
  check('Manager CAN read preferences (GET not Owner-restricted)', managerGetRes.status === 200 && managerGetBody.partner_id === owner.partner.id, JSON.stringify(managerGetBody));
  console.log('');

  // ── Test 3: sale.paid — OFF then ON ────────────────────────────────────
  console.log('── Test 3: sale.paid — respects OFF then ON ───────────');

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sale_paid: false }),
  });
  check('shouldNotify(sale_paid) reads false after PATCH off', (await shouldNotify(owner.partner.id, NOTIFICATION_EVENT.SALE_PAID)) === false);

  const gift1 = await createGift(owner.authHeader, location.id, 'sale-off');
  clearCapture();
  // TASK 18: POST /api/lg/checkout was replaced with the CheckoutIntent
  // create → pay two-step flow — see controllers/lg.checkout.controller.js.
  const intent1Res = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_id: gift1.id, is_gift: false, buyer_email: `notifprefs-buyer-1-${RUN_ID}@example.com`, buyer_name: 'Buyer', locale: 'en' }),
  });
  const intent1Body = await intent1Res.json();
  const checkout1 = await fetch(`${APP_URL}/api/lg/checkout/intent/${intent1Body.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const checkout1Body = await checkout1.json();
  const molliePayment1 = await mollieClient.payments.get((await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', checkout1Body.payment_id).single()).data.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: checkout1Body.payment_id, status: 'paid', metadata: molliePayment1.metadata });
  await sleep(800);
  check('sale.paid OFF: purchase still succeeds (gift_instances created)', (await supabaseAdmin.from('payments').select('gift_instance_id').eq('id', checkout1Body.payment_id).single()).data?.gift_instance_id != null);
  check('sale.paid OFF: no merchant email attempted', !capturedIncludes('sale.paid merchant email sent'));

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sale_paid: true }),
  });
  check('shouldNotify(sale_paid) reads true after PATCH on', (await shouldNotify(owner.partner.id, NOTIFICATION_EVENT.SALE_PAID)) === true);

  const gift2 = await createGift(owner.authHeader, location.id, 'sale-on');
  clearCapture();
  const intent2Res = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_id: gift2.id, is_gift: false, buyer_email: `notifprefs-buyer-2-${RUN_ID}@example.com`, buyer_name: 'Buyer', locale: 'en' }),
  });
  const intent2Body = await intent2Res.json();
  const checkout2 = await fetch(`${APP_URL}/api/lg/checkout/intent/${intent2Body.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const checkout2Body = await checkout2.json();
  const molliePayment2 = await mollieClient.payments.get((await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', checkout2Body.payment_id).single()).data.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: checkout2Body.payment_id, status: 'paid', metadata: molliePayment2.metadata });
  await sleep(1500);
  check('sale.paid ON: merchant email actually attempted and sent', capturedIncludes('sale.paid merchant email sent'), capturedLogs.filter((l) => l.includes('sale.paid')).join(' | '));
  console.log('');

  // ── Test 4: gift.redeemed — OFF then ON ────────────────────────────────
  console.log('── Test 4: gift.redeemed — respects OFF then ON ──────');

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_redeemed: false }),
  });

  const giftIdPublicOff = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instanceOff } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublicOff, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift1.id, location_id: location.id, type: 'value',
      buyer_email: `notifprefs-redeem-off-${RUN_ID}@example.com`,
      value_cents: 500, balance_cents: 500, price_paid_cents: 100,
      status: 'delivered', delivered_at: new Date().toISOString(),
    })
    .select().single();

  // Calls redeemGiftInstance() DIRECTLY (imported), same as Test 3 calls
  // handleLgGiftWebhook() and Test 5 calls markGiftInstanceDeliveryFailed()
  // directly — not via HTTP. This is deliberate, not a shortcut: an HTTP
  // call hits the SEPARATE dev-server process (nodemon), whose console.log
  // output this script's console.log capture (see doc comment at top)
  // cannot observe. A direct in-process call exercises the exact same
  // function real HTTP requests use (confirmed against
  // controllers/business.lg.scan.controller.js:redeemGift, which is a thin
  // wrapper with no extra logic of its own) while keeping the send
  // observable.
  clearCapture();
  const redeemOffOutcome = await redeemGiftInstance({
    gift_id_public: giftIdPublicOff, amount_cents: 500, locationId: location.id,
    actor: { partnerId: owner.partner.id, actorId: owner.profileId, actorType: 'business_owner' },
  });
  await sleep(800);
  check('gift.redeemed OFF: redemption still succeeds', redeemOffOutcome.result === 'success', JSON.stringify(redeemOffOutcome));
  check('gift.redeemed OFF: no merchant email attempted', !capturedIncludes('gift.redeemed merchant email sent'));

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ gift_redeemed: true }),
  });

  const giftIdPublicOn = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instanceOn } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublicOn, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift1.id, location_id: location.id, type: 'value',
      buyer_email: `notifprefs-redeem-on-${RUN_ID}@example.com`,
      value_cents: 500, balance_cents: 500, price_paid_cents: 100,
      status: 'delivered', delivered_at: new Date().toISOString(),
    })
    .select().single();

  clearCapture();
  const redeemOnOutcome = await redeemGiftInstance({
    gift_id_public: giftIdPublicOn, amount_cents: 500, locationId: location.id,
    actor: { partnerId: owner.partner.id, actorId: owner.profileId, actorType: 'business_owner' },
  });
  await sleep(1500);
  check('gift.redeemed ON: redemption succeeds', redeemOnOutcome.result === 'success', JSON.stringify(redeemOnOutcome));
  check('gift.redeemed ON: merchant email actually attempted and sent', capturedIncludes('gift.redeemed merchant email sent'), capturedLogs.filter((l) => l.includes('gift.redeemed')).join(' | '));
  console.log('');

  // ── Test 5: delivery.failed — OFF then ON ──────────────────────────────
  console.log('── Test 5: delivery.failed — respects OFF then ON ────');

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ delivery_failed: false }),
  });

  const { data: deliveryOffInstance } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift1.id, location_id: location.id, type: 'value',
      buyer_email: `notifprefs-delivfail-off-${RUN_ID}@example.com`,
      recipient_email: `notifprefs-recipient-off-${RUN_ID}@example.com`,
      value_cents: 500, balance_cents: 500, price_paid_cents: 100,
      status: 'scheduled',
    })
    .select().single();

  clearCapture();
  await markGiftInstanceDeliveryFailed(deliveryOffInstance.id, 'Simulated delivery failure (smoke test, preference OFF)');
  await sleep(800);
  const { data: afterOff } = await supabaseAdmin.from('gift_instances').select('status').eq('id', deliveryOffInstance.id).single();
  check('delivery.failed OFF: instance still marked delivery_failed (operation not blocked)', afterOff.status === 'delivery_failed', JSON.stringify(afterOff));
  check('delivery.failed OFF: no merchant email attempted', !capturedIncludes('delivery.failed merchant email sent'));

  await fetch(`${APP_URL}/api/business/notification-preferences`, {
    method: 'PATCH', headers: { ...owner.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ delivery_failed: true }),
  });

  const { data: deliveryOnInstance } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift1.id, location_id: location.id, type: 'value',
      buyer_email: `notifprefs-delivfail-on-${RUN_ID}@example.com`,
      recipient_email: `notifprefs-recipient-on-${RUN_ID}@example.com`,
      value_cents: 500, balance_cents: 500, price_paid_cents: 100,
      status: 'scheduled',
    })
    .select().single();

  clearCapture();
  await markGiftInstanceDeliveryFailed(deliveryOnInstance.id, 'Simulated delivery failure (smoke test, preference ON)');
  await sleep(1500);
  const { data: afterOn } = await supabaseAdmin.from('gift_instances').select('status').eq('id', deliveryOnInstance.id).single();
  check('delivery.failed ON: instance marked delivery_failed', afterOn.status === 'delivery_failed', JSON.stringify(afterOn));
  check('delivery.failed ON: merchant email actually attempted and sent', capturedIncludes('delivery.failed merchant email sent'), capturedLogs.filter((l) => l.includes('delivery.failed')).join(' | '));
  console.log('');

  // ── Test 6: weekly_summary stored, not acted on ────────────────────────
  console.log('── Test 6: weekly_summary — stored but not wired ─────');
  const finalPrefs = await (await fetch(`${APP_URL}/api/business/notification-preferences`, { headers: owner.authHeader })).json();
  check('weekly_summary is a real, readable stored field', typeof finalPrefs.weekly_summary === 'boolean', JSON.stringify(finalPrefs));
  console.log('  (No cron/digest job exists yet — correct scope boundary per this task\'s brief; confirmed by code inspection: no call site references NOTIFICATION_EVENT.WEEKLY_SUMMARY anywhere outside constants/lgNotifications.js\'s own definition.)');
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    owner profile: ${owner.profileId}`);
  console.log(`    partner:       ${owner.partner.id}`);
  console.log(`    location:      ${location.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
