/**
 * verify-reapprove-with-active-subscription.js
 *
 * Direct user-found bug, reproduced live on a real business ("Tofa-2"):
 * a business that already PAID (real, active lg_subscription), then got
 * sent back for changes (admin "Request changes" from
 * approved_awaiting_payment/paid_awaiting_activation — a real, deliberate
 * feature), fixed the issue, and got re-approved, ended up stuck: Plan
 * payment correctly refused to charge them again (already has an active
 * subscription), but `approveOnboarding` unconditionally reset
 * `onboarding_status` to `approved_awaiting_payment` regardless — a real
 * navigation dead end (Plan page bounces to Activate, Activate's own
 * "Choose a plan" bounces back to Plan, forever).
 *
 * Verifies: re-approving a partner that already has a real, ACTIVE
 * lg_subscription lands them directly on `paid_awaiting_activation`, not
 * `approved_awaiting_payment` — skipping a payment they've already made.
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
  console.log('=== VERIFYING: re-approving a business that already paid does not force them to pay again ===\n');

  const suffix = Date.now().toString().slice(-6);
  const bcrypt = (await import('bcrypt')).default;
  const adminEmail = `test-reapprove-admin-${suffix}@localgifts.test`;
  const adminPassword = `AdminPass123!${suffix}`;
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) }).select().single();
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  console.log('1. Setting up a partner back in in_review, with a REAL ACTIVE subscription from a prior payment...');
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({ email: `reapprove-${suffix}@example.com`, password: 'Test1234!', email_confirm: true });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email: `reapprove-${suffix}@example.com`, name: '[SMOKE TEST] Reapprove Owner' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
  const { data: partner, error: pErr } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Reapprove Biz ${suffix}`, email: `reapprove-${suffix}@example.com`, profile_id: authUser.user.id,
    referral_code: `REF-RA-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
    onboarding_status: 'in_review', phone_verified: true, active: true,
  }).select('*').single();
  if (pErr) throw pErr;
  // Real, active subscription — simulating "already paid once, sent back for changes, now resubmitted."
  await supabaseAdmin.from('lg_subscriptions').insert({ partner_id: partner.id, plan_type: 'day_one', status: 'active', price_cents: 9900 });
  await supabaseAdmin.from('partner_onboarding_reviews').insert({
    partner_id: partner.id, revision: 2, review_target: 'business_and_first_gift', status: 'in_review', submitted_at: new Date().toISOString(),
  });

  console.log('\n2. Admin approves (as if approving the resubmission)...');
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/approve`, { method: 'POST', headers: adminHeaders });
  const approveBody = await approveRes.json();
  assert('Approve succeeds (200)', approveRes.status === 200, JSON.stringify(approveBody));
  assert('Status skips straight to paid_awaiting_activation (payment already done)', approveBody.onboarding_status === 'paid_awaiting_activation', JSON.stringify(approveBody));

  console.log('\n3. Confirming a business WITHOUT a prior active subscription still gets the normal approved_awaiting_payment...');
  const { data: partner2 } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Reapprove Fresh Biz ${suffix}`, email: `reapprove-fresh-${suffix}@example.com`, profile_id: authUser.user.id,
    referral_code: `REF-RAF-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
    onboarding_status: 'in_review', phone_verified: true, active: true,
  }).select('*').single();
  await supabaseAdmin.from('partner_onboarding_reviews').insert({
    partner_id: partner2.id, revision: 1, review_target: 'business_and_first_gift', status: 'in_review', submitted_at: new Date().toISOString(),
  });
  const approveRes2 = await fetch(`${APP_URL}/api/admin/partners/${partner2.id}/approve`, { method: 'POST', headers: adminHeaders });
  const approveBody2 = await approveRes2.json();
  assert('A genuinely first-time approval still lands on approved_awaiting_payment (no regression)', approveBody2.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approveBody2));

  console.log('\n4. Cleaning up...');
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner2.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner2.id);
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
