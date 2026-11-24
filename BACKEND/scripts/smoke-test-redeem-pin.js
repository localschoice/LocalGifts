/**
 * scripts/smoke-test-redeem-pin.js
 *
 * Phase 2, TASK 6 (closes out Phase 2) — live smoke test of the Redeem
 * PIN System.
 *
 * What this proves, end-to-end against the real running server and real
 * Supabase writes (same pattern as the other scripts/smoke-test-*.js):
 *   1. Only the Owner can generate/rotate a location's PIN — a real
 *      Manager session gets 403 owner_only.
 *   2. A valid PIN produces a working session token, and that session
 *      genuinely redeems a real gift — through BOTH entry points (public
 *      routes/lg.scan.js AND the authenticated business route).
 *   3. That same session is ACTIVELY REJECTED (not just lacking a
 *      permission) on a gift-management endpoint AND a Team/billing
 *      endpoint — the core AUTH-02 requirement, proven by a real request,
 *      not just design intent.
 *   4. A PIN session cannot be used to generate a new PIN.
 *   5. A PIN session is rejected against a DIFFERENT location than the
 *      one it's scoped to (rule 75).
 *   6. Repeated wrong-PIN attempts trigger progressive rate limiting —
 *      free attempts, then a cooldown that also blocks a SUBSEQUENT
 *      CORRECT PIN while locked — with no near-miss information leaked
 *      (identical error message regardless of how wrong the guess was).
 *   7. Idempotency Keys (Task 5) are confirmed NOT required on the PIN
 *      verify endpoint (deliberately out of scope per this task's own
 *      brief).
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for every prior smoke-test script in this repo.
 *
 * Usage: node scripts/smoke-test-redeem-pin.js
 * Requires: the local dev server running on PORT.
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
  const email = `redeempin-smoketest-owner-${suffix}-${RUN_ID}@example.com`;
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
      name: `[SMOKE TEST] Redeem PIN QA ${suffix} ${RUN_ID}`,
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
      name: `[SMOKE TEST] Redeem PIN QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-redeem-pin-qa-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor redeem PIN tests.',
      description_en: 'Test location for redeem PIN smoke tests.',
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

async function createGiftAndInstance(ownerAuthHeader, locationId, suffix) {
  const createGiftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: 500 }),
  });
  const gift = await createGiftRes.json();
  await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift.id}/publish`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Idempotency-Key': crypto.randomUUID() },
  });

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id,
      location_id: locationId,
      type: 'value',
      buyer_email: `redeempin-buyer-${suffix}-${RUN_ID}@example.com`,
      value_cents: 500,
      balance_cents: 500,
      price_paid_cents: 100,
      status: 'delivered',
      delivered_at: new Date().toISOString(),
    })
    .select()
    .single();

  return { gift, instance };
}

async function main() {
  console.log('');
  console.log('🧪  TASK 6 — Redeem PIN System Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const owner = await createOwnerAndPartner('A');
  const locationA = await createLocation(owner.partner.id, 'A');
  const locationB = await createLocation(owner.partner.id, 'B');
  console.log(`  Created owner/partner: ${owner.partner.id}`);
  console.log(`  Created location A: ${locationA.id}`);
  console.log(`  Created location B: ${locationB.id}`);

  // A real Manager, direct-inserted (bypassing the email invite/accept
  // flow — legitimate service-role shortcut, same precedent as every
  // prior smoke test pre-seeding capability/subscription rows directly).
  const managerEmail = `redeempin-smoketest-manager-${RUN_ID}@example.com`;
  const managerPassword = `SmokeTest!${RUN_ID}`;
  const { data: managerAuth } = await supabaseAdmin.auth.admin.createUser({ email: managerEmail, password: managerPassword, email_confirm: true, user_metadata: { name: 'Manager' } });
  await supabaseAdmin.from('profiles').insert({ id: managerAuth.user.id, name: 'Manager', email: managerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: managerAuth.user.id, role: 'partner' });
  await supabaseAdmin.from('partner_members').insert({
    partner_id: owner.partner.id, profile_id: managerAuth.user.id, name: 'Manager', email: managerEmail,
    base_role: 'manager', permission_templates: [], status: 'active',
  });
  const { data: managerSession } = await supabaseAnon.auth.signInWithPassword({ email: managerEmail, password: managerPassword });
  const managerAuthHeader = { Authorization: `Bearer ${managerSession.session.access_token}` };
  console.log('  Created a real Manager (direct-inserted, active) for the Owner-only test');
  console.log('');

  // ── Test 1: Owner-only PIN generation ─────────────────────────────────
  console.log('── Test 1: Only the Owner can generate/rotate a PIN ──');

  const managerGenRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/redeem-pin`, { method: 'POST', headers: managerAuthHeader });
  const managerGenBody = await managerGenRes.json();
  check('Manager attempting to generate a PIN gets 403 owner_only', managerGenRes.status === 403 && managerGenBody.error === 'owner_only', JSON.stringify(managerGenBody));

  const ownerGenRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/redeem-pin`, { method: 'POST', headers: owner.authHeader });
  const ownerGenBody = await ownerGenRes.json();
  check('Owner generates a PIN successfully, plaintext returned once', ownerGenRes.status === 200 && /^\d{6}$/.test(ownerGenBody.pin), JSON.stringify(ownerGenBody));
  const pinA = ownerGenBody.pin;

  const { data: rotateAuditEvent } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('partner_id', owner.partner.id)
    .eq('action', 'redeem_pin_rotated')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  check('PIN rotation is audit-logged (actor_type=business_owner)', rotateAuditEvent?.actor_type === 'business_owner' && rotateAuditEvent?.actor_id === owner.profileId, JSON.stringify(rotateAuditEvent));

  const metaRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/redeem-pin`, { headers: owner.authHeader });
  const metaBody = await metaRes.json();
  check('GET metadata returns has_pin=true and rotated_at, NEVER the plaintext', metaRes.status === 200 && metaBody.has_pin === true && !!metaBody.rotated_at && !('pin' in metaBody), JSON.stringify(metaBody));
  console.log('');

  // ── Test 2: Verify → session → real redemption via BOTH entry points ──
  console.log('── Test 2: Verified PIN session redeems real gifts (both entry points) ──');

  const verifyRes = await fetch(`${APP_URL}/api/lg/redeem-pin/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }, // deliberately no Idempotency-Key — see Test 6
    body: JSON.stringify({ locationId: locationA.id, pin: pinA }),
  });
  const verifyBody = await verifyRes.json();
  check('Correct PIN verification succeeds and returns a session token', verifyRes.status === 200 && !!verifyBody.token, JSON.stringify(verifyBody));
  const pinToken = verifyBody.token;
  const pinAuthHeader = { Authorization: `Bearer ${pinToken}` };

  const { gift: giftA1, instance: instanceA1 } = await createGiftAndInstance(owner.authHeader, locationA.id, 'public');
  const publicRedeemRes = await fetch(`${APP_URL}/api/lg/scan/redeem`, {
    method: 'POST',
    headers: { ...pinAuthHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ scan_token: locationA.scan_token, gift_id_public: instanceA1.gift_id_public, amount_cents: 500 }),
  });
  const publicRedeemBody = await publicRedeemRes.json();
  check('PIN session redeems via the PUBLIC entry point (routes/lg.scan.js)', publicRedeemRes.status === 200 && publicRedeemBody.result === 'success', JSON.stringify(publicRedeemBody));

  const { instance: instanceA2 } = await createGiftAndInstance(owner.authHeader, locationA.id, 'business');
  const businessRedeemRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/scan/redeem`, {
    method: 'POST',
    headers: { ...pinAuthHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ gift_id_public: instanceA2.gift_id_public, amount_cents: 500 }),
  });
  const businessRedeemBody = await businessRedeemRes.json();
  check('SAME PIN session redeems via the AUTHENTICATED business entry point too', businessRedeemRes.status === 200 && businessRedeemBody.result === 'success', JSON.stringify(businessRedeemBody));

  const { count: redeemedAuditCount } = await supabaseAdmin
    .from('audit_events')
    .select('id', { count: 'exact', head: true })
    .eq('partner_id', owner.partner.id)
    .eq('action', 'gift_redeemed')
    .eq('actor_type', 'redeem_pin_staff');
  check('Both redemptions logged with actor_type=redeem_pin_staff (not system, not business_owner)', redeemedAuditCount === 2, `count=${redeemedAuditCount}`);
  console.log('');

  // ── Test 3: ACTIVELY REJECTED on gift-management and Team/billing ────
  console.log('── Test 3: PIN session is ACTIVELY REJECTED elsewhere (core AUTH-02) ──');

  const { gift: giftForPause } = await createGiftAndInstance(owner.authHeader, locationA.id, 'reject-test');
  const giftMgmtRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/gifts/${giftForPause.id}/pause`, {
    method: 'POST',
    headers: { ...pinAuthHeader, 'Idempotency-Key': crypto.randomUUID() },
  });
  check('PIN session on a GIFT-MANAGEMENT endpoint (pause) is rejected, not silently under-permissioned', giftMgmtRes.status === 401 || giftMgmtRes.status === 403, `status=${giftMgmtRes.status}`);

  const teamRes = await fetch(`${APP_URL}/api/business/team`, { headers: pinAuthHeader });
  check('PIN session on a TEAM endpoint is rejected', teamRes.status === 401 || teamRes.status === 403, `status=${teamRes.status}`);

  const billingRes = await fetch(`${APP_URL}/api/business/subscription`, { headers: pinAuthHeader });
  check('PIN session on a BILLING endpoint is rejected', billingRes.status === 401 || billingRes.status === 403, `status=${billingRes.status}`);

  const auditRes = await fetch(`${APP_URL}/api/admin/partners/${owner.partner.id}/audit-events`, { headers: pinAuthHeader });
  check('PIN session on an ADMIN endpoint is rejected outright (different token family entirely)', auditRes.status === 401 || auditRes.status === 403, `status=${auditRes.status}`);

  const generateNewPinRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/redeem-pin`, { method: 'POST', headers: pinAuthHeader });
  check('A PIN session cannot be used to generate a NEW PIN', generateNewPinRes.status === 401 || generateNewPinRes.status === 403, `status=${generateNewPinRes.status}`);
  console.log('');

  // ── Test 4: PIN is scoped to its own location, rejected elsewhere ─────
  console.log('── Test 4: PIN session rejected against a DIFFERENT location ──');

  const { instance: instanceB } = await createGiftAndInstance(owner.authHeader, locationB.id, 'cross-location');
  const crossLocationRes = await fetch(`${APP_URL}/api/lg/scan/redeem`, {
    method: 'POST',
    headers: { ...pinAuthHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ scan_token: locationB.scan_token, gift_id_public: instanceB.gift_id_public, amount_cents: 500 }),
  });
  const crossLocationBody = await crossLocationRes.json();
  check('Location A\'s PIN session rejected when used against Location B\'s scan_token', crossLocationRes.status === 403 && crossLocationBody.error === 'pin_location_mismatch', JSON.stringify(crossLocationBody));
  console.log('');

  // ── Test 5: Rate limiting — progressive cooldown, no near-miss leak ──
  console.log('── Test 5: Wrong-PIN attempts are rate-limited, no near-miss leak ──');

  const ownerGenBRes = await fetch(`${APP_URL}/api/business/locations/${locationB.id}/redeem-pin`, { method: 'POST', headers: owner.authHeader });
  const pinB = (await ownerGenBRes.json()).pin;

  // Four deliberately wrong guesses (a 6-digit random PIN colliding with
  // any of these is a 1-in-a-million chance, not worth guarding against).
  const wrongGuesses = ['111111', '222222', '333333', '444444'];
  const attemptResults = [];
  for (const guess of wrongGuesses) {
    const res = await fetch(`${APP_URL}/api/lg/redeem-pin/verify`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationId: locationB.id, pin: guess }),
    });
    attemptResults.push({ status: res.status, body: await res.json() });
  }

  check('First 3 wrong attempts are free (401, no retry_after_seconds)', attemptResults.slice(0, 3).every((r) => r.status === 401 && !r.body.retry_after_seconds), JSON.stringify(attemptResults.slice(0, 3)));
  check('4th wrong attempt triggers a cooldown (401 with retry_after_seconds > 0)', attemptResults[3].status === 401 && attemptResults[3].body.retry_after_seconds > 0, JSON.stringify(attemptResults[3]));

  const messages = new Set(attemptResults.map((r) => r.body.message));
  check('Identical error message across all wrong attempts — no near-miss/config info leaked', messages.size === 1, JSON.stringify([...messages]));

  const correctDuringLockoutRes = await fetch(`${APP_URL}/api/lg/redeem-pin/verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locationId: locationB.id, pin: pinB }),
  });
  const correctDuringLockoutBody = await correctDuringLockoutRes.json();
  check('The CORRECT PIN is still blocked while locked out (429 rate_limited)', correctDuringLockoutRes.status === 429 && correctDuringLockoutBody.error === 'rate_limited', JSON.stringify(correctDuringLockoutBody));

  const { data: rateLimitRow } = await supabaseAdmin
    .from('verification_rate_limits')
    .select('failed_count, locked_until')
    .eq('scope', `redeem_pin:${locationB.id}`)
    .maybeSingle();
  check('verification_rate_limits row reflects 4 failures and a future lockout', rateLimitRow?.failed_count === 4 && new Date(rateLimitRow.locked_until) > new Date(), JSON.stringify(rateLimitRow));
  console.log('');

  // ── Test 6: Idempotency Keys confirmed NOT required here ─────────────
  console.log('── Test 6: Idempotency Key deliberately NOT required on PIN verify ──');
  check(
    'PIN verify already succeeded earlier (Test 2) with no Idempotency-Key header sent — confirms it is not gated by requireIdempotencyKey',
    verifyRes.status === 200,
    'see Test 2 above'
  );
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    owner profile: ${owner.profileId}`);
  console.log(`    partner:       ${owner.partner.id}`);
  console.log(`    location A:    ${locationA.id}`);
  console.log(`    location B:    ${locationB.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
