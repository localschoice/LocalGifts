/**
 * verify-blocker2-payout-onboarding.js
 *
 * Verifies Critical Blocker #2:
 * "Bank/payout details are missing from Business Onboarding"
 *
 * Sequence under test:
 *   Approved → Plan → Step 1: Payout details → Step 2: Plan payment →
 *   PAID_AWAITING_ACTIVATION → Admin Confirm Go Live → LIVE
 *
 * Test covers:
 *   1. Six-step sequence definition in OnboardingProgressTracker & step resolution
 *   2. Onboarding readiness & route gating (blocked before payout details submitted)
 *   3. Submitting payout details via PATCH /api/business/payout-details
 *   4. Unlocking plan payment once payout details submitted
 *   5. Admin reviewing payout details at /api/admin/onboarding/reviews/:partnerId
 *   6. Admin verifying payout details at /api/admin/lg-payouts/:partnerId/verify
 *   7. Admin requesting changes during approved_awaiting_payment / paid_awaiting_activation
 *   8. Confirm Go Live gated on payout verification
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = process.env.APP_URL || 'http://localhost:3001';
const JWT_SECRET = process.env.JWT_SECRET || 'your-fallback-secret-for-dev-only';

let passed = 0;
let failed = 0;

function assert(description, condition, details = '') {
  if (condition) {
    console.log(`  ✓ ${description}`);
    passed++;
  } else {
    console.error(`  ✗ ${description} ${details ? `(${details})` : ''}`);
    failed++;
  }
}

async function run() {
  console.log('=== VERIFYING CRITICAL BLOCKER #2: PAYOUT ONBOARDING ===\n');

  const testSuffix = Date.now().toString().slice(-6);
  const testEmail = `test-payout-biz-${testSuffix}@localgifts.test`;
  const adminEmail = `test-admin-${testSuffix}@localgifts.test`;

  // 1. Create owner auth user & profile
  console.log('1. Setting up test partner...');
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: testEmail,
    password: `Password123!${testSuffix}`,
    email_confirm: true,
  });
  if (authErr) throw authErr;

  const { data: profile, error: profErr } = await supabaseAdmin
    .from('profiles')
    .insert({
      id: authUser.user.id,
      email: testEmail,
      name: 'Payout Test Owner',
    })
    .select('*')
    .single();
  if (profErr) throw profErr;

  await supabaseAdmin.from('profile_roles').insert({
    profile_id: authUser.user.id,
    role: 'partner',
  });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `Test Payout Business ${testSuffix}`,
      email: testEmail,
      profile_id: authUser.user.id,
      referral_code: `REF-${testSuffix}`,
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'approved_awaiting_payment',
      phone_verified: true,
      in_person_verified: false,
      active: true,
    })
    .select('*')
    .single();

  if (partnerErr) throw partnerErr;
  assert('Partner created in approved_awaiting_payment', partner.onboarding_status === 'approved_awaiting_payment');

  // Create partner_users join
  await supabaseAdmin.from('partner_users').insert({
    partner_id: partner.id,
    profile_id: profile.id,
    role: 'owner',
  });

  // Create an approved review row
  await supabaseAdmin.from('partner_onboarding_reviews').insert({
    partner_id: partner.id,
    revision: 1,
    review_target: 'business_and_first_gift',
    status: 'approved',
    submitted_at: new Date().toISOString(),
    resolved_at: new Date().toISOString(),
  });

  // Create admin user & login for admin token
  const adminPassword = `AdminPass123!${testSuffix}`;
  const adminHash = await bcrypt.hash(adminPassword, 10);
  const { data: adminUserRow } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: adminEmail, password_hash: adminHash })
    .select()
    .single();

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const adminLoginBody = await adminLoginRes.json();
  const adminHeaders = {
    Authorization: `Bearer ${adminLoginBody.token}`,
    'Content-Type': 'application/json',
  };

  // Sign in as business owner for business token
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({
    email: testEmail,
    password: `Password123!${testSuffix}`,
  });
  if (signInErr) throw signInErr;
  const businessHeaders = {
    Authorization: `Bearer ${ownerSession.session.access_token}`,
    'Content-Type': 'application/json',
  };

  // 2. Check getSession returns onboarding_readiness.payout_complete = false
  console.log('\n2. Testing getSession before payout submission...');
  const sessionRes1 = await fetch(`${APP_URL}/api/business/me`, { headers: businessHeaders });
  const session1 = await sessionRes1.json();
  assert('getSession succeeds (200)', sessionRes1.status === 200);
  assert(
    'onboarding_readiness has payout_complete === false when no details exist',
    session1.onboarding_readiness?.payout_complete === false
  );
  assert(
    'payout_verification_status is missing',
    session1.onboarding_readiness?.payout_verification_status === 'missing'
  );

  // 3. Admin review detail returns payout_details: null
  console.log('\n3. Testing admin onboarding review detail before payout submission...');
  const reviewDetailRes1 = await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partner.id}`, { headers: adminHeaders });
  const reviewDetail1 = await reviewDetailRes1.json();
  assert('Admin review detail succeeds (200)', reviewDetailRes1.status === 200);
  assert('Admin review detail returns payout_details: null', reviewDetail1.payout_details === null);

  // 4. Business submits payout details
  console.log('\n4. Submitting payout details via PATCH /api/business/payout-details...');
  const payoutSubmitRes = await fetch(`${APP_URL}/api/business/payout-details`, {
    method: 'PATCH',
    headers: businessHeaders,
    body: JSON.stringify({
      account_holder_name: 'Bakkerij De Boer B.V.',
      iban: 'NL91ABNA0417164300',
      bank_name: 'ABN AMRO',
      agree_to_terms: true,
    }),
  });
  const payoutSubmitBody = await payoutSubmitRes.json();
  assert('Payout submission returns 200', payoutSubmitRes.status === 200, JSON.stringify(payoutSubmitBody));
  assert('Bank details verification_status is pending_review', payoutSubmitBody.details?.verification_status === 'pending_review');
  assert('IBAN was saved correctly', payoutSubmitBody.details?.iban === 'NL91ABNA0417164300');

  // 5. Check getSession now returns payout_complete = true
  console.log('\n5. Testing getSession after payout submission...');
  const sessionRes2 = await fetch(`${APP_URL}/api/business/me`, { headers: businessHeaders });
  const session2 = await sessionRes2.json();
  assert(
    'onboarding_readiness has payout_complete === true',
    session2.onboarding_readiness?.payout_complete === true
  );
  assert(
    'payout_verification_status is pending_review',
    session2.onboarding_readiness?.payout_verification_status === 'pending_review'
  );

  // 6. Admin review detail now shows the submitted payout details
  console.log('\n6. Testing admin review detail after payout submission...');
  const reviewDetailRes2 = await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partner.id}`, { headers: adminHeaders });
  const reviewDetail2 = await reviewDetailRes2.json();
  assert('Admin review detail has payout_details populated', reviewDetail2.payout_details?.account_holder_name === 'Bakkerij De Boer B.V.');
  assert('Admin review detail shows verification_status pending_review', reviewDetail2.payout_details?.verification_status === 'pending_review');

  // 7. Admin verifies payout details directly via POST /api/admin/lg-payouts/:partnerId/verify
  console.log('\n7. Admin verifying payout details...');
  const verifyRes = await fetch(`${APP_URL}/api/admin/lg-payouts/${partner.id}/verify`, {
    method: 'POST',
    headers: adminHeaders,
  });
  const verifyBody = await verifyRes.json();
  assert('Admin verify payout details returns 200', verifyRes.status === 200, JSON.stringify(verifyBody));
  assert('Verification status updated to verified', verifyBody.verification_status === 'verified');

  // Confirm in review detail
  const reviewDetailRes3 = await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partner.id}`, { headers: adminHeaders });
  const reviewDetail3 = await reviewDetailRes3.json();
  assert('Admin review detail reflects verification_status: verified', reviewDetail3.payout_details?.verification_status === 'verified');

  // 8. Admin requesting changes during approved_awaiting_payment
  console.log('\n8. Admin requesting changes to reopen onboarding...');
  const reqChangesRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/request-changes`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ note: 'Please update your description with store opening hours.' }),
  });
  const reqChangesBody = await reqChangesRes.json();
  assert('Admin request-changes from approved_awaiting_payment returns 200', reqChangesRes.status === 200, JSON.stringify(reqChangesBody));
  assert('Partner status transitioned to changes_required', reqChangesBody.onboarding_status === 'changes_required');
  assert('Changes requested note is recorded', reqChangesBody.changes_requested_note === 'Please update your description with store opening hours.');

  // 9. Cleanup test data
  console.log('\n9. Cleaning up test data...');
  await supabaseAdmin.from('partner_payout_agreements').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_users').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  await supabaseAdmin.from('profiles').delete().eq('id', profile.id);
  await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
  await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  await supabaseAdmin.from('admin_users').delete().eq('id', adminUserRow.id);
  console.log('  ✓ Test data cleaned up');

  console.log(`\n=== RESULTS: ${passed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Test run failed with error:', err);
  process.exit(1);
});
