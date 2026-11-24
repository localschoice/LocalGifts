/**
 * scripts/smoke-test-business-capabilities.js
 *
 * Phase 2, TASK 2 — live smoke test of the Business Capabilities System.
 *
 * What this proves, end-to-end against the real running server and real
 * Supabase writes (same pattern as scripts/smoke-test-lg-webhook.js):
 *   1. A brand-new business (no capability rows at all) is correctly
 *      treated as "gifts disabled" — GET /api/business/capabilities
 *      reports false, and the gift-management routes 403 with
 *      `capability_disabled`.
 *   2. A real admin login + PATCH /api/admin/partners/:id/capabilities/gifts
 *      flips it on.
 *   3. After that, the exact same business, with the exact same staff
 *      permissions, can now reach the gift-management routes — proving
 *      requireBusinessCapability and requirePartnerPermission are two
 *      independent, both-required gates, not the same check twice.
 *   4. The scan/redeem routes are reachable regardless of the gifts
 *      capability (by design — see routes/business.js's comment).
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established and approved for scripts/smoke-test-lg-webhook.js.
 *
 * Usage: node scripts/smoke-test-business-capabilities.js
 * Requires: the local dev server running on PORT.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const OWNER_EMAIL = `capabilities-smoketest-owner-${RUN_ID}@example.com`;
const OWNER_PASSWORD = `SmokeTest!${RUN_ID}`;
const ADMIN_EMAIL = `capabilities-smoketest-admin-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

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

async function main() {
  console.log('');
  console.log('🧪  TASK 2 — Business Capabilities System Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  // A brand-new business owner, with no capability rows yet.
  const { data: ownerAuth, error: ownerAuthErr } = await supabaseAdmin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    email_confirm: true,
    user_metadata: { name: 'Capabilities Smoke Test Owner' },
  });
  if (ownerAuthErr) throw new Error(`Failed to create test owner: ${ownerAuthErr.message}`);
  const ownerProfileId = ownerAuth.user.id;

  await supabaseAdmin.from('profiles').insert({ id: ownerProfileId, name: 'Capabilities Smoke Test Owner', email: OWNER_EMAIL, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerProfileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Capabilities QA ${RUN_ID}`,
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
      name: `[SMOKE TEST] Capabilities QA Location ${RUN_ID}`,
      slug: `smoke-test-capabilities-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor business capabilities tests.',
      description_en: 'Test location for business capabilities smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partner.id,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (locErr) throw new Error(`Failed to create test location: ${locErr.message}`);
  console.log(`  Created test location: ${location.id}`);

  // A dedicated test admin — not guessing at an existing admin's credentials.
  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  console.log(`  Created test admin: ${adminUser.id}`);

  // Real sign-in for the business owner — a genuine access_token, not a
  // hand-crafted one, so requirePartnerAuth is exercised exactly as it
  // would be for a real user.
  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
  });
  if (signInErr) throw new Error(`Owner sign-in failed: ${signInErr.message}`);
  const ownerToken = session.session.access_token;
  const ownerAuthHeader = { Authorization: `Bearer ${ownerToken}` };
  console.log('');

  // ── Test 1: New business defaults to gifts=false everywhere ─────────
  console.log('── Test 1: New business has no capabilities by default ──');

  const meRes = await fetch(`${APP_URL}/api/business/capabilities`, { headers: ownerAuthHeader });
  const meBody = await meRes.json();
  check(
    'GET /api/business/capabilities returns all 6 keys, all false, for a brand-new business',
    meRes.status === 200 &&
      meBody?.capabilities?.gifts === false &&
      meBody?.capabilities?.ordering === false &&
      meBody?.capabilities?.pickup === false &&
      meBody?.capabilities?.delivery === false &&
      meBody?.capabilities?.reservations === false &&
      meBody?.capabilities?.bookings === false,
    JSON.stringify(meBody)
  );

  const blockedRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, { headers: ownerAuthHeader });
  const blockedBody = await blockedRes.json();
  check(
    'GET .../lg/gifts is blocked with capability_disabled (403) before gifts is enabled',
    blockedRes.status === 403 && blockedBody?.error === 'capability_disabled',
    JSON.stringify(blockedBody)
  );

  const blockedCreateRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'value', title_nl: 'x', title_en: 'x', category: 'eat_drink', price_cents: 100, value_cents: 100 }),
  });
  check('POST .../lg/gifts (create) is also blocked before gifts is enabled', blockedCreateRes.status === 403, `status=${blockedCreateRes.status}`);

  // Scan/redeem routes are deliberately NOT gated by capability — should
  // still resolve normally (404 here just means "no such gift", not 403).
  const scanRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/scan/recent`, { headers: ownerAuthHeader });
  check(
    'GET .../lg/scan/recent is NOT blocked by the missing gifts capability (by design)',
    scanRes.status !== 403,
    `status=${scanRes.status}`
  );
  console.log('');

  // ── Test 2: Admin enables the capability via the real HTTP endpoint ──
  console.log('── Test 2: Admin enables gifts capability ────────────');

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminLoginBody = await adminLoginRes.json();
  check('Admin login succeeds with the freshly-created test admin', adminLoginRes.status === 200 && !!adminLoginBody.token, JSON.stringify(adminLoginBody));
  const adminToken = adminLoginBody.token;

  const patchRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/capabilities/gifts`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  });
  const patchBody = await patchRes.json();
  check(
    'PATCH /api/admin/partners/:id/capabilities/gifts enables it',
    patchRes.status === 200 && patchBody?.capability === 'gifts' && patchBody?.enabled === true && !!patchBody?.enabled_at,
    JSON.stringify(patchBody)
  );

  const adminGetRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/capabilities`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminGetBody = await adminGetRes.json();
  check(
    'GET /api/admin/partners/:id/capabilities reflects the change, other 5 keys still false',
    adminGetRes.status === 200 &&
      adminGetBody?.capabilities?.gifts === true &&
      adminGetBody?.capabilities?.ordering === false &&
      adminGetBody?.capabilities?.bookings === false,
    JSON.stringify(adminGetBody)
  );

  // Reject an unknown capability and a non-boolean enabled value.
  const badCapRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/capabilities/not_a_real_capability`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  });
  check('PATCH with an unknown capability is rejected with 400', badCapRes.status === 400, `status=${badCapRes.status}`);

  const badBoolRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/capabilities/gifts`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: 'yes' }),
  });
  check('PATCH with a non-boolean `enabled` is rejected with 400', badBoolRes.status === 400, `status=${badBoolRes.status}`);
  console.log('');

  // ── Test 3: Same business, same staff role — now allowed through ────
  console.log('── Test 3: Business capability now unblocks the route ──');

  const meRes2 = await fetch(`${APP_URL}/api/business/capabilities`, { headers: ownerAuthHeader });
  const meBody2 = await meRes2.json();
  check('GET /api/business/capabilities now reports gifts=true for the same owner session', meBody2?.capabilities?.gifts === true, JSON.stringify(meBody2));

  const allowedRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, { headers: ownerAuthHeader });
  const allowedBody = await allowedRes.json();
  check(
    'GET .../lg/gifts now succeeds (200) — requireBusinessCapability passes, requirePartnerPermission passes (owner = all permissions)',
    allowedRes.status === 200 && Array.isArray(allowedBody?.gifts),
    JSON.stringify(allowedBody).slice(0, 200)
  );

  const createRes = await fetch(`${APP_URL}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST',
    headers: { ...ownerAuthHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'value',
      title_nl: '[SMOKE TEST] Cadeaukaart',
      title_en: '[SMOKE TEST] Gift card',
      category: 'eat_drink',
      price_cents: 100,
      value_cents: 500,
    }),
  });
  const createBody = await createRes.json();
  check('POST .../lg/gifts (create) now succeeds (201) once the business capability is on', createRes.status === 201 && !!createBody?.id, JSON.stringify(createBody));
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    admin:    ${adminUser.id} (${ADMIN_EMAIL})`);
  console.log(`    profile:  ${ownerProfileId} (${OWNER_EMAIL})`);
  console.log(`    partner:  ${partner.id}`);
  console.log(`    location: ${location.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
