/**
 * verify-location-activation-bypass-fix.js
 *
 * Direct user-found bug: "can i go live without approving payout
 * details?" — real, confirmed gap: `PUT /api/admin/locations/:id` and the
 * "toggle active" quick action could flip `locations.active = true`
 * directly, completely bypassing ALL 9 Confirm Go Live guards (payout
 * verification, business/Gift approval consistency, subscription payment,
 * etc.) — the exact thing that makes a self-registered business publicly
 * visible/orderable is `locations.active`, and it was reachable through a
 * generic, onboarding-unaware admin edit endpoint.
 *
 * Verifies:
 *   1. A location whose partner is NOT live cannot be activated via the
 *      generic PUT endpoint (409).
 *   2. Same location cannot be activated via the "toggle active" quick
 *      action either (409).
 *   3. `active` genuinely stays false in the DB after both attempts.
 *   4. Deactivating (active: false) is still always allowed regardless of
 *      onboarding status (no regression).
 *   5. Once the partner is genuinely 'live', activating the SAME location
 *      via both endpoints works normally (no regression for the real,
 *      legitimate admin use case — e.g. re-activating a live business
 *      after a temporary suspension).
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = process.env.APP_URL || 'http://localhost:3001';

let passed = 0, failed = 0;
function assert(description, condition, details = '') {
  if (condition) { console.log(`  ✓ ${description}`); passed++; }
  else { console.error(`  ✗ ${description} ${details ? `(${details})` : ''}`); failed++; }
}

async function run() {
  console.log('=== VERIFYING: location activation cannot bypass onboarding/payout guards ===\n');

  const suffix = Date.now().toString().slice(-6);
  const adminEmail = `test-activation-bypass-admin-${suffix}@localgifts.test`;
  const bcrypt = (await import('bcrypt')).default;
  const adminPassword = `AdminPass123!${suffix}`;
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) }).select().single();
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  console.log('1. Setting up a partner still in draft (NOT live) + an inactive location...');
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: `activation-bypass-${suffix}@example.com`, password: 'Test1234!', email_confirm: true });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email: `activation-bypass-${suffix}@example.com`, name: '[SMOKE TEST] Activation Bypass Owner' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner, error: partnerErr } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Activation Bypass Biz ${suffix}`, email: `activation-bypass-${suffix}@example.com`, profile_id: authUser.user.id,
    referral_code: `REF-AB-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
    onboarding_status: 'draft', phone_verified: true, active: true,
  }).select('*').single();
  if (partnerErr) throw partnerErr;
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Activation Bypass Loc ${suffix}`, slug: `smoke-activation-bypass-${suffix}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Bypass St', partner_id: partner.id, active: false,
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select('*').single();

  console.log('\n2. Attempting to activate via PUT /api/admin/locations/:id (should be BLOCKED)...');
  const putRes = await fetch(`${APP_URL}/api/admin/locations/${location.id}`, {
    method: 'PUT', headers: adminHeaders, body: JSON.stringify({ active: true }),
  });
  const putBody = await putRes.json();
  assert('PUT with active:true is rejected (409)', putRes.status === 409, JSON.stringify(putBody));
  assert('Error mentions onboarding not complete', putBody.error === 'onboarding_not_complete', JSON.stringify(putBody));

  const { data: afterPut } = await supabaseAdmin.from('locations').select('active').eq('id', location.id).maybeSingle();
  assert('DB: location.active is STILL false after the blocked PUT', afterPut.active === false);

  console.log('\n3. Attempting to activate via the "toggle active" quick action (should be BLOCKED)...');
  const toggleRes = await fetch(`${APP_URL}/api/admin/locations/${location.id}/toggle`, { method: 'PATCH', headers: adminHeaders });
  assert('Toggle-active is rejected (409)', toggleRes.status === 409, `got ${toggleRes.status}`);

  const { data: afterToggle } = await supabaseAdmin.from('locations').select('active').eq('id', location.id).maybeSingle();
  assert('DB: location.active is STILL false after the blocked toggle', afterToggle.active === false);

  console.log('\n4. Deactivating (active:false) is still always allowed, no regression...');
  await supabaseAdmin.from('locations').update({ active: true }).eq('id', location.id); // simulate an already-active edge case
  const deactivateRes = await fetch(`${APP_URL}/api/admin/locations/${location.id}`, {
    method: 'PUT', headers: adminHeaders, body: JSON.stringify({ active: false }),
  });
  assert('PUT with active:false succeeds even while onboarding incomplete', deactivateRes.status === 200, `got ${deactivateRes.status}`);

  console.log('\n5. Once the partner is genuinely live, activation works normally (no regression)...');
  await supabaseAdmin.from('partners').update({ onboarding_status: 'live' }).eq('id', partner.id);
  const putLiveRes = await fetch(`${APP_URL}/api/admin/locations/${location.id}`, {
    method: 'PUT', headers: adminHeaders, body: JSON.stringify({ active: true }),
  });
  assert('PUT with active:true succeeds once the partner is live', putLiveRes.status === 200, `got ${putLiveRes.status}`);
  const { data: finalLoc } = await supabaseAdmin.from('locations').select('active').eq('id', location.id).maybeSingle();
  assert('DB: location.active is now true', finalLoc.active === true);

  console.log('\n6. Toggle-active also works normally once live...');
  const toggleLiveRes = await fetch(`${APP_URL}/api/admin/locations/${location.id}/toggle`, { method: 'PATCH', headers: adminHeaders });
  assert('Toggle-active succeeds once live (deactivating this time)', toggleLiveRes.status === 200, `got ${toggleLiveRes.status}`);

  console.log('\n7. Cleaning up...');
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
  await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
  await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  await supabaseAdmin.from('admin_users').delete().eq('id', adminUserRow.id);

  console.log(`\n=== RESULTS: ${passed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Test run failed with error:', err);
  process.exit(1);
});
