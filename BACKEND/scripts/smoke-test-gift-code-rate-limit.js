/**
 * scripts/smoke-test-gift-code-rate-limit.js
 *
 * Phase 4, TASK 16 — live smoke test of rate-limiting on manual Gift-code
 * verification (closes docs/KNOWN_ISSUES.md #6, a client-flagged launch
 * blocker). Proves, against the real running backend and real Supabase
 * writes, the exact same progressive-cooldown/no-near-miss-leak posture
 * already proven for the Redeem PIN (scripts/smoke-test-redeem-pin.js's
 * own "Test 5" is the pattern this mirrors):
 *
 *   1. The first 3 wrong gift-code guesses against a location are free
 *      (404 "Gift not found", no retry_after_seconds).
 *   2. The 4th wrong guess triggers a cooldown (404 WITH retry_after_seconds).
 *   3. A subsequent attempt — even with a REAL, CORRECT code — is blocked
 *      outright (429 rate_limited) while locked out; no near-miss info
 *      differs between a wrong guess and the real code being blocked.
 *   4. The lockout is scoped PER LOCATION — a different location's
 *      check-gift calls are completely unaffected.
 *   5. Both real entry points (public routes/lg.js and the business-
 *      authenticated routes/business.js path) share the SAME rate-limit
 *      bucket for a given location — failures via one entry point count
 *      toward, and can lock out, the other.
 *   6. A real, valid code found within the free-attempt budget resets the
 *      counter (`recordSuccess`), confirmed via the `verification_rate_limits`
 *      row directly.
 *
 * Usage: node scripts/smoke-test-gift-code-rate-limit.js
 * Requires: the local dev server running on PORT (3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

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

async function createOwnerAndPartner(suffix) {
  const email = `delivered+lg-ratelimit-owner-${suffix}-${RUN_ID}@resend.dev`;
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
      name: `[SMOKE TEST] Gift Code Rate Limit QA ${suffix} ${RUN_ID}`,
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

async function createLocation(partnerId, suffix) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Gift Code Rate Limit QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-gcrl-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true, partner_id: partnerId,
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

/** A real, valid gift instance at the given location — used to prove a real code still works, and to prove it's correctly BLOCKED once locked out. */
async function createRealInstance(locationId, suffix) {
  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: locationId, type: 'value',
      title_nl: `[SMOKE TEST] ${suffix}`, title_en: `[SMOKE TEST] ${suffix}`,
      category: 'eat_drink', price_cents: 100, value_cents: 500, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`createRealInstance(${suffix}) gift: ${giftErr.message}`);

  const { data: payment, error: payErr } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: `tr_gcrl_${suffix}_${RUN_ID}`, product: 'lg_gift',
      customer_email: `delivered+gcrl-buyer-${RUN_ID}@resend.dev`, customer_name: 'Buyer',
      pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(),
      amount_cents: 500, original_amount: 5, discount_amount: 0,
      status: 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString(),
    }).select().single();
  if (payErr) throw new Error(`createRealInstance(${suffix}) payment: ${payErr.message}`);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: locationId, type: 'value',
      buyer_email: `delivered+gcrl-buyer-${RUN_ID}@resend.dev`, value_cents: 500, balance_cents: 500,
      price_paid_cents: 500, status: 'active', payment_id: payment.id, delivered_at: new Date().toISOString(),
    }).select().single();
  if (instErr) throw new Error(`createRealInstance(${suffix}) instance: ${instErr.message}`);
  return instance;
}

function wrongCode() {
  return crypto.randomBytes(9).toString('base64url').slice(0, 12);
}

async function main() {
  console.log('\n🧪  TASK 16 — Gift-Code Rate Limiting Smoke Test\n');
  console.log(`    run id: ${RUN_ID}\n`);

  console.log('── Setup ─────────────────────────────────────────────');
  const ownerA = await createOwnerAndPartner('A');
  const locationA = await createLocation(ownerA.partner.id, 'A');
  const instanceA = await createRealInstance(locationA.id, 'A');
  console.log(`  Location A: ${locationA.id} (scan_token=${locationA.scan_token.slice(0, 8)}…), real code=${instanceA.gift_id_public}`);

  const ownerB = await createOwnerAndPartner('B');
  const locationB = await createLocation(ownerB.partner.id, 'B');
  console.log(`  Location B: ${locationB.id} (unrelated, isolation control)`);
  console.log('');

  // ── Test 1: first 3 wrong guesses are free (public entry point) ──────
  console.log('── Test 1: First 3 wrong gift-code guesses are free (public entry point) ─');
  const attemptResults = [];
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${APP_URL}/api/lg/scan/location/${locationA.scan_token}/gift/${wrongCode()}`);
    attemptResults.push({ status: res.status, body: await res.json() });
  }
  check(
    'First 3 wrong attempts are free (404 "Gift not found", no retry_after_seconds)',
    attemptResults.slice(0, 3).every((r) => r.status === 404 && r.body.error === 'Gift not found' && !r.body.retry_after_seconds),
    JSON.stringify(attemptResults.slice(0, 3))
  );
  check(
    '4th wrong attempt triggers a cooldown (404 WITH retry_after_seconds > 0)',
    attemptResults[3].status === 404 && attemptResults[3].body.retry_after_seconds > 0,
    JSON.stringify(attemptResults[3])
  );
  console.log('');

  // ── Test 2: locked out — even the REAL code is blocked, no near-miss leak ─
  console.log('── Test 2: Locked out — the REAL code is blocked too, no near-miss leak ─');
  const realCodeDuringLockoutRes = await fetch(`${APP_URL}/api/lg/scan/location/${locationA.scan_token}/gift/${instanceA.gift_id_public}`);
  const realCodeDuringLockoutBody = await realCodeDuringLockoutRes.json();
  check(
    'The real, correct code is still blocked while locked out (429 rate_limited)',
    realCodeDuringLockoutRes.status === 429 && realCodeDuringLockoutBody.error === 'rate_limited',
    JSON.stringify(realCodeDuringLockoutBody)
  );
  check(
    'Lockout response has the exact same generic shape as a wrong-code lockout — no near-miss/reason field',
    Object.keys(realCodeDuringLockoutBody).sort().join(',') === 'error,message,retry_after_seconds',
    JSON.stringify(Object.keys(realCodeDuringLockoutBody))
  );

  const { data: rateLimitRow } = await supabaseAdmin
    .from('verification_rate_limits')
    .select('*')
    .eq('scope', `gift_code:${locationA.id}`)
    .maybeSingle();
  check(
    'verification_rate_limits row reflects 4 failures and a future lockout',
    rateLimitRow?.failed_count === 4 && new Date(rateLimitRow.locked_until) > new Date(),
    JSON.stringify(rateLimitRow)
  );
  console.log('');

  // ── Test 3: shared bucket across BOTH entry points ────────────────────
  console.log('── Test 3: Business-authenticated entry point shares the SAME per-location bucket ─');
  const businessCheckDuringLockoutRes = await fetch(
    `${APP_URL}/api/business/locations/${locationA.id}/lg/scan/check-gift/${instanceA.gift_id_public}`,
    { headers: ownerA.authHeader }
  );
  const businessCheckDuringLockoutBody = await businessCheckDuringLockoutRes.json();
  check(
    'The business-authenticated path is ALSO rate-limited for the same location (429), proving the shared bucket',
    businessCheckDuringLockoutRes.status === 429 && businessCheckDuringLockoutBody.error === 'rate_limited',
    JSON.stringify(businessCheckDuringLockoutBody)
  );
  console.log('');

  // ── Test 4: a DIFFERENT location is completely unaffected ────────────
  console.log('── Test 4: A different location\'s attempts are unaffected ─────');
  const otherLocationRes = await fetch(`${APP_URL}/api/lg/scan/location/${locationB.scan_token}/gift/${wrongCode()}`);
  const otherLocationBody = await otherLocationRes.json();
  check(
    "Location B's own wrong-guess attempt is a normal free 404, not rate-limited",
    otherLocationRes.status === 404 && !otherLocationBody.retry_after_seconds,
    JSON.stringify(otherLocationBody)
  );
  console.log('');

  // ── Test 5: a real code found within budget resets the counter ───────
  console.log('── Test 5: A real code found within the free-attempt budget resets the counter ─');
  const instanceB = await createRealInstance(locationB.id, 'B');
  const findRealRes = await fetch(`${APP_URL}/api/lg/scan/location/${locationB.scan_token}/gift/${instanceB.gift_id_public}`);
  const findRealBody = await findRealRes.json();
  check('A real code at Location B is found successfully (200)', findRealRes.status === 200 && findRealBody.gift_id_public === instanceB.gift_id_public, JSON.stringify(findRealBody));

  const { data: rateLimitRowB } = await supabaseAdmin
    .from('verification_rate_limits')
    .select('*')
    .eq('scope', `gift_code:${locationB.id}`)
    .maybeSingle();
  check(
    'recordSuccess reset Location B\'s counter to 0, no lockout',
    rateLimitRowB?.failed_count === 0 && !rateLimitRowB?.locked_until,
    JSON.stringify(rateLimitRowB)
  );
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed\n`);
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    partner A: ${ownerA.partner.id}, location A: ${locationA.id}`);
  console.log(`    partner B: ${ownerB.partner.id}, location B: ${locationB.id}\n`);

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌  Smoke test crashed:', err);
  process.exit(1);
});
