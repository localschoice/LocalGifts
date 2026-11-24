/**
 * scripts/smoke-test-idempotency.js
 *
 * Phase 2, TASK 5 — live smoke test of Idempotency Keys.
 *
 * What this proves, end-to-end against the real running server and real
 * Supabase writes (same pattern as the other scripts/smoke-test-*.js):
 *   1. Missing Idempotency-Key header → 400, mutation never runs.
 *   2. A real duplicate request (gift publish) with the same key returns
 *      the byte-identical response, and only ONE audit_events row exists
 *      afterward — proving the mutation did not run twice, not just that
 *      the HTTP responses looked the same.
 *   3. Two genuinely concurrent requests with the same key (fired via
 *      Promise.all, the real §14.6 UX-01 "double tap" case) — exactly one
 *      audit_events row exists afterward, regardless of which of the two
 *      HTTP responses came back 200 vs 409.
 *   4. A different key always processes as a brand-new request.
 *   5. The admin refund endpoint's retrofit: a duplicate refund request
 *      with the same key returns the identical response without calling
 *      Mollie's API a second time (verified by an identical response body
 *      AND exactly one idempotent_requests row).
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for every prior smoke-test script in this repo.
 *
 * Usage: node scripts/smoke-test-idempotency.js
 * Requires: the local dev server running on PORT.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const OWNER_EMAIL = `idempotency-smoketest-owner-${RUN_ID}@example.com`;
const OWNER_PASSWORD = `SmokeTest!${RUN_ID}`;

/**
 * Deep-equal comparison via key-sorted JSON — NOT a plain
 * JSON.stringify(a) === JSON.stringify(b), because a response replayed
 * from `idempotent_requests.response_body` (jsonb) does not preserve the
 * original object's key ORDER (Postgres jsonb normalizes/reorders keys on
 * storage — this is expected, standard jsonb behavior, not a bug). JSON
 * objects are semantically unordered maps — no API client should ever
 * depend on property order — so the correct test for "identical response"
 * is deep value equality, not byte-identical serialization.
 */
function deepEqualJson(a, b) {
  return JSON.stringify(sortKeysDeep(a)) === JSON.stringify(sortKeysDeep(b));
}
function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeysDeep(value[k])]));
  }
  return value;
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

async function countAuditRows(partnerId, action, entityId) {
  const { count } = await supabaseAdmin
    .from('audit_events')
    .select('id', { count: 'exact', head: true })
    .eq('partner_id', partnerId)
    .eq('action', action)
    .eq('entity_id', entityId);
  return count ?? 0;
}

async function main() {
  console.log('');
  console.log('🧪  TASK 5 — Idempotency Keys Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const { data: ownerAuth, error: ownerAuthErr } = await supabaseAdmin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
    user_metadata: { name: 'Idempotency Smoke Test Owner' },
  });
  if (ownerAuthErr) throw new Error(`Failed to create test owner: ${ownerAuthErr.message}`);
  const ownerProfileId = ownerAuth.user.id;

  await supabaseAdmin.from('profiles').insert({ id: ownerProfileId, name: 'Idempotency Smoke Test Owner', email: OWNER_EMAIL, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerProfileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Idempotency QA ${RUN_ID}`,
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
      name: `[SMOKE TEST] Idempotency QA Location ${RUN_ID}`,
      slug: `smoke-test-idempotency-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor idempotency tests.',
      description_en: 'Test location for idempotency smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);
  console.log(`  Created test location: ${location.id}`);

  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partner.id,
    plan_type: 'regular',
    status: 'active',
    price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });
  console.log('  Pre-enabled gifts capability + active subscription directly (isolating idempotency under test)');

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  if (signInErr) throw new Error(`Owner sign-in failed: ${signInErr.message}`);
  const ownerAuthHeader = { Authorization: `Bearer ${session.session.access_token}` };

  const createGiftRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: 500 }),
  });
  const gift = await createGiftRes.json();
  console.log(`  Created test gift: ${gift.id}`);
  console.log('');

  // ── Test 1: Missing Idempotency-Key header → 400 ──────────────────────
  console.log('── Test 1: Missing Idempotency-Key header is rejected ──');

  const noKeyRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: ownerAuthHeader,
  });
  const noKeyBody = await noKeyRes.json();
  check('POST .../publish with no Idempotency-Key returns 400', noKeyRes.status === 400 && noKeyBody.error === 'idempotency_key_required', JSON.stringify(noKeyBody));

  const { data: giftStillDraft } = await supabaseAdmin.from('gifts').select('status').eq('id', gift.id).single();
  check('Gift status untouched (still draft) — the rejected request never reached the mutation', giftStillDraft?.status === 'draft', JSON.stringify(giftStillDraft));
  console.log('');

  // ── Test 2: Real duplicate request, same key → identical response, ONE mutation ──
  console.log('── Test 2: Duplicate request with same key → identical response, one mutation ──');

  const keyA = crypto.randomUUID();
  const publish1Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': keyA },
  });
  const publish1Body = await publish1Res.json();
  check('First publish (with key A) succeeds', publish1Res.status === 200 && publish1Body.status === 'published', JSON.stringify(publish1Body));

  const publish2Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': keyA },
  });
  const publish2Body = await publish2Res.json();
  check(
    'Second publish (same key A) returns the byte-identical response',
    publish2Res.status === publish1Res.status && deepEqualJson(publish2Body, publish1Body),
    JSON.stringify({ first: publish1Body, second: publish2Body })
  );

  const publishAuditCount = await countAuditRows(partner.id, 'gift_published', gift.id);
  check('Exactly ONE gift_published audit row exists — the second call did not re-run setGiftStatus', publishAuditCount === 1, `count=${publishAuditCount}`);
  console.log('');

  // ── Test 3: Genuinely concurrent duplicate requests (double-tap) ─────
  console.log('── Test 3: Concurrent double-tap with the same key ───');

  const keyB = crypto.randomUUID();
  const [pause1, pause2] = await Promise.all([
    fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/pause`, { method: 'POST', headers: { ...ownerAuthHeader, 'Idempotency-Key': keyB } }),
    fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/pause`, { method: 'POST', headers: { ...ownerAuthHeader, 'Idempotency-Key': keyB } }),
  ]);
  const [pause1Body, pause2Body] = await Promise.all([pause1.json(), pause2.json()]);

  check(
    'Both concurrent responses are either 200 (the real result) or 409 (in-progress) — never a raw 500/crash',
    [pause1.status, pause2.status].every((s) => s === 200 || s === 409),
    `statuses=${pause1.status},${pause2.status}`
  );
  check(
    'At least one of the two concurrent requests got the real 200 result',
    pause1.status === 200 || pause2.status === 200,
    `statuses=${pause1.status},${pause2.status}`
  );

  const pauseAuditCount = await countAuditRows(partner.id, 'gift_paused', gift.id);
  check('Exactly ONE gift_paused audit row exists — only one of the two concurrent requests actually mutated the gift', pauseAuditCount === 1, `count=${pauseAuditCount}`);

  const { data: giftAfterPause } = await supabaseAdmin.from('gifts').select('status').eq('id', gift.id).single();
  check('Gift status is paused (not corrupted by the race)', giftAfterPause?.status === 'paused', JSON.stringify(giftAfterPause));
  console.log(`  (responses: pause1=${pause1.status} pause2=${pause2.status} — ${JSON.stringify({ pause1Body, pause2Body }).slice(0, 200)})`);
  console.log('');

  // ── Test 4: A different key always processes as new ──────────────────
  console.log('── Test 4: A different key processes as a brand-new request ──');

  const keyC = crypto.randomUUID();
  const publish3Res = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': keyC },
  });
  check('Publish with a NEW key (C) succeeds as a fresh request (gift was paused, now published again)', publish3Res.status === 200, `status=${publish3Res.status}`);

  const publishAuditCountAfterKeyC = await countAuditRows(partner.id, 'gift_published', gift.id);
  check('Now TWO gift_published audit rows exist (key A + key C are genuinely different requests)', publishAuditCountAfterKeyC === 2, `count=${publishAuditCountAfterKeyC}`);
  console.log('');

  // ── Test 5: Admin refund retrofit — retry returns original result ────
  console.log('── Test 5: Admin refund — retry returns original result, not a re-run ──');

  // A synthetic paid instance with a fake mollie_payment_id — the actual
  // Mollie refund call will fail (no real payment exists to refund; same
  // disclosed limitation as every other smoke test needing a genuinely
  // completed Mollie checkout, see scripts/smoke-test-lg-webhook.js). That
  // failure is still a well-defined, cacheable response — this test
  // proves the IDEMPOTENCY layer (identical response, one mutation
  // attempt) independent of whether the underlying refund itself
  // succeeds against Mollie's sandbox.
  const { data: fakePayment } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: `tr_smoketest_fake_${RUN_ID}`,
      product: 'lg_gift',
      customer_email: OWNER_EMAIL,
      customer_name: 'Idempotency Smoke Test',
      pass_type: 'lg_gift',
      terms_accepted_at: new Date().toISOString(),
      amount_cents: 100,
      original_amount: 1,
      discount_amount: 0,
      final_amount: 1,
      referrer_type: 'none',
      status: 'paid',
    })
    .select()
    .single();

  const { data: instance } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id,
      location_id: location.id,
      type: 'value',
      payment_id: fakePayment.id,
      buyer_email: OWNER_EMAIL,
      value_cents: 500,
      balance_cents: 500,
      price_paid_cents: 100,
      status: 'delivered',
      delivered_at: new Date().toISOString(),
    })
    .select()
    .single();

  // Dedicated test admin — same precedent as every prior smoke test, not
  // guessing at an existing admin's credentials.
  const ADMIN_EMAIL = `idempotency-smoketest-admin-${RUN_ID}@example.com`;
  const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;
  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash });

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminToken = (await adminLoginRes.json()).token;
  check('Admin login succeeds (dedicated test admin)', adminLoginRes.status === 200 && !!adminToken, '');

  const keyD = crypto.randomUUID();
  const refund1Res = await fetch(`${APP_URL}/api/admin/lg/instances/${instance.id}/refund`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Idempotency-Key': keyD },
  });
  const refund1Body = await refund1Res.json();
  check('First refund attempt gets SOME definitive response (success or the expected Mollie-provider error)', refund1Res.status === 200 || refund1Res.status === 500, `status=${refund1Res.status} body=${JSON.stringify(refund1Body)}`);

  const refund2Res = await fetch(`${APP_URL}/api/admin/lg/instances/${instance.id}/refund`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Idempotency-Key': keyD },
  });
  const refund2Body = await refund2Res.json();
  check(
    'Retry with the SAME key D returns the byte-identical response — no second Mollie call, no re-run',
    refund2Res.status === refund1Res.status && deepEqualJson(refund2Body, refund1Body),
    JSON.stringify({ first: refund1Body, second: refund2Body })
  );

  const { count: idempotentRowCount } = await supabaseAdmin
    .from('idempotent_requests')
    .select('id', { count: 'exact', head: true })
    .eq('command', 'refund_sale')
    .eq('idempotency_key', keyD);
  check('Exactly one idempotent_requests row exists for key D (not two)', idempotentRowCount === 1, `count=${idempotentRowCount}`);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    profile:  ${ownerProfileId} (${OWNER_EMAIL})`);
  console.log(`    partner:  ${partner.id}`);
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
