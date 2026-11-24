/**
 * verify-blocker2-payout-reject.js
 *
 * Verifies the RE-REVERTED Critical Blocker #2 flow (client's own confirmed
 * required order): Business + first Gift approved BY ADMIN first → THEN
 * payout details → THEN plan payment → PAID_AWAITING_ACTIVATION → Admin
 * Confirm Go Live. Plus the NEW "admin can reject payout details with a
 * note" feature (direct project-owner request).
 *
 * Sequence under test:
 *   1. submitForReview succeeds WITHOUT payout details (confirms the
 *      revert — this used to be required pre-submission, no longer is).
 *   2. Admin approves business+Gift → approved_awaiting_payment.
 *   3. Business submits payout details (valid IBAN).
 *   4. Admin REJECTS them with a note.
 *   5. getSession reflects rejected + the note; GET /api/business/payout-
 *      details also carries the note.
 *   6. Business resubmits (edits) — verification_status resets to
 *      pending_review AND the stale note is cleared.
 *   7. Admin approves — verified, note stays cleared.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = process.env.APP_URL || 'http://localhost:3001';

let passed = 0, failed = 0;
function assert(description, condition, details = '') {
  if (condition) { console.log(`  ✓ ${description}`); passed++; }
  else { console.error(`  ✗ ${description} ${details ? `(${details})` : ''}`); failed++; }
}

async function run() {
  console.log('=== VERIFYING CRITICAL BLOCKER #2 (re-reverted): payout AFTER approval + admin reject ===\n');

  const suffix = Date.now().toString().slice(-6);
  const email = `test-payout-reject-${suffix}@localgifts.test`;
  const adminEmail = `test-payout-reject-admin-${suffix}@localgifts.test`;
  const password = `Password123!${suffix}`;

  console.log('1. Setting up a fresh draft business + a valid first Gift...');
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true });
  if (authErr) throw authErr;
  const { data: profile } = await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email, name: '[SMOKE TEST] Payout Reject Owner' }).select('*').single();
  await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Payout Reject Biz ${suffix}`, email, profile_id: authUser.user.id,
      referral_code: `REF-PR-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'draft', phone_verified: true, active: true,
    }).select('*').single();
  if (partnerErr) throw partnerErr;

  await supabaseAdmin.from('partner_users').insert({ partner_id: partner.id, profile_id: profile.id, role: 'owner' });
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Payout Reject Location ${suffix}`, slug: `smoke-payout-reject-${suffix}`, category: 'Eat & Drink',
    description_nl: 'Een geweldige testzaak.', description_en: 'A great test business.', address: '1 Reject Street',
    partner_id: partner.id, active: true, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select('*').single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Reject Voucher', title_en: '[SMOKE TEST] Reject Voucher',
    category: 'eat_drink', price_cents: 5000, value_cents: 5000, status: 'draft',
  }).select('*').single();

  const adminPassword = `AdminPass123!${suffix}`;
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 10) }).select().single();
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  const adminHeaders = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw signInErr;
  const bizHeaders = { Authorization: `Bearer ${ownerSession.session.access_token}`, 'Content-Type': 'application/json' };

  // 2. Submit for review WITHOUT payout details — must SUCCEED now (revert confirmed).
  console.log('\n2. Submitting for review WITHOUT payout details (should succeed — the revert)...');
  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: bizHeaders });
  const submitBody = await submitRes.json();
  assert('Submit succeeds (200) without payout details', submitRes.status === 200, JSON.stringify(submitBody));
  assert('Status is now in_review', submitBody.onboarding_status === 'in_review');

  // 3. Admin approves business + Gift.
  console.log('\n3. Admin approving business + Gift...');
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partner.id}/approve`, { method: 'POST', headers: adminHeaders });
  const approveBody = await approveRes.json();
  assert('Approve succeeds (200)', approveRes.status === 200, JSON.stringify(approveBody));
  assert('Status is now approved_awaiting_payment', approveBody.onboarding_status === 'approved_awaiting_payment');

  // 4. getSession — payout not yet submitted, business/gift approved.
  const s1 = await (await fetch(`${APP_URL}/api/business/me`, { headers: bizHeaders })).json();
  assert('payout_complete === false right after approval (asked for AFTER, not before)', s1.onboarding_readiness?.payout_complete === false);

  // 5. Business submits payout details (valid IBAN).
  console.log('\n4. Business submits payout details...');
  const payoutRes = await fetch(`${APP_URL}/api/business/payout-details`, {
    method: 'PATCH', headers: bizHeaders,
    body: JSON.stringify({ account_holder_name: 'Reject Test Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true }),
  });
  assert('Payout submission succeeds (200)', payoutRes.status === 200);

  // 6. Admin REJECTS with a note.
  console.log('\n5. Admin rejects payout details with a note...');
  const rejectNoAuth = await fetch(`${APP_URL}/api/admin/lg-payouts/${partner.id}/reject`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ note: '' }) });
  assert('Reject WITHOUT a note is rejected (400)', rejectNoAuth.status === 400, `got ${rejectNoAuth.status}`);

  const rejectRes = await fetch(`${APP_URL}/api/admin/lg-payouts/${partner.id}/reject`, {
    method: 'POST', headers: adminHeaders, body: JSON.stringify({ note: "The account holder name doesn't match your business name." }),
  });
  const rejectBody = await rejectRes.json();
  assert('Reject with a note succeeds (200)', rejectRes.status === 200, JSON.stringify(rejectBody));
  assert('verification_status is now rejected', rejectBody.verification_status === 'rejected');

  // 7. getSession + payout-details reflect the rejection + note.
  console.log('\n6. Checking business sees the rejection + note...');
  const s2 = await (await fetch(`${APP_URL}/api/business/me`, { headers: bizHeaders })).json();
  assert('payout_verification_status is rejected', s2.onboarding_readiness?.payout_verification_status === 'rejected');
  assert('payout_complete is STILL true (fields are present — rejection is a separate signal)', s2.onboarding_readiness?.payout_complete === true);

  const detailsRes = await (await fetch(`${APP_URL}/api/business/payout-details`, { headers: bizHeaders })).json();
  assert('GET payout-details carries the admin note', detailsRes.details?.admin_note === "The account holder name doesn't match your business name.");

  // 8. Business resubmits (edits) — resets to pending_review, clears the note.
  console.log('\n7. Business resubmits payout details (fixing the issue)...');
  const resubmitRes = await fetch(`${APP_URL}/api/business/payout-details`, {
    method: 'PATCH', headers: bizHeaders,
    body: JSON.stringify({ account_holder_name: '[SMOKE TEST] Payout Reject Biz ' + suffix, iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true }),
  });
  const resubmitBody = await resubmitRes.json();
  assert('Resubmit succeeds (200)', resubmitRes.status === 200);
  assert('verification_status resets to pending_review', resubmitBody.details?.verification_status === 'pending_review');
  assert('admin_note is cleared on resubmission', resubmitBody.details?.admin_note == null);

  // 9. Admin approves this time.
  console.log('\n8. Admin verifies the resubmitted payout details...');
  const verifyRes = await fetch(`${APP_URL}/api/admin/lg-payouts/${partner.id}/verify`, { method: 'POST', headers: adminHeaders });
  const verifyBody = await verifyRes.json();
  assert('Verify succeeds (200)', verifyRes.status === 200);
  assert('verification_status is now verified', verifyBody.verification_status === 'verified');

  const s3 = await (await fetch(`${APP_URL}/api/business/me`, { headers: bizHeaders })).json();
  assert('payout_verification_status is verified (business no longer forced back to payout-details)', s3.onboarding_readiness?.payout_verification_status === 'verified');

  // 10. Admin review-detail page's own data source (onboardingReviews service) sees it too.
  console.log('\n9. Admin onboarding review-detail reflects the final verified state...');
  const reviewDetail = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partner.id}`, { headers: adminHeaders })).json();
  assert('Review detail shows verified, no stale note', reviewDetail.payout_details?.verification_status === 'verified' && reviewDetail.payout_details?.admin_note == null);

  console.log('\n10. Cleaning up test data...');
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_payout_agreements').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  await supabaseAdmin.from('partner_users').delete().eq('partner_id', partner.id);
  await supabaseAdmin.from('partners').delete().eq('id', partner.id);
  await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
  await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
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
