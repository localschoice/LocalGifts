/**
 * TASK 36 (Phase 8, part 2) — Admin Verification Workflow, real end-to-end.
 *
 * Builds a real in_review business via TASK 35's own real pipeline
 * (register → complete profile → create Gift → submit for review), then
 * drives every new admin endpoint against it with a real admin JWT.
 *
 * Usage: node scripts/smoke-test-admin-onboarding-review.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
// A SEPARATE anon-key client for real owner sign-ins — matching this
// project's own established convention (smoke-test-business-capabilities.js)
// for a real, concrete reason: calling `.auth.signInWithPassword()` directly
// on `supabaseAdmin` silently REPLACES that client's active session for
// every subsequent request with the signed-in owner's own session, so later
// `supabaseAdmin.from('partners')...` reads start running under THAT
// owner's RLS instead of the service-role bypass — confirmed live (a
// same-process re-read of a row this script itself just wrote came back
// null, while a freshly-started process reading the identical row id
// succeeded immediately, every time — the exact signature of this bug,
// not a real eventual-consistency issue).
import supabaseAnon from '../config/supabase.js';

// NOT process.env.APP_URL — that's set to a real ngrok tunnel URL in this
// project's .env (used for real public links elsewhere), which returns an
// HTML interstitial page to a bare server-to-server fetch, not JSON. Same
// convention smoke-test-business-capabilities.js already uses for the same
// reason.
const APP_URL = `http://localhost:${process.env.PORT || 3001}`;

let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const OWNER_EMAIL = `admin-review-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `admin-review-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

async function main() {
  console.log('\n🧪 TASK 36 — Admin onboarding review, real end-to-end\n');

  // ── Setup: a real self-registered, submitted business ──────────────────
  console.log('── Setup: real self-registered business, submitted for review ──');

  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Admin Review Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Admin Review Biz', category: 'Eat & Drink',
      address: '1 Review Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Real business registration succeeds', regRes.status === 201, JSON.stringify(regBody));
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  check('Owner can sign in after verification', !signInErr && !!ownerSession?.session, signInErr?.message);
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  const patchRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  check('Profile completion (descriptions) succeeds', patchRes.status === 200, await patchRes.text());

  const giftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Cadeau', title_en: '[SMOKE TEST] Gift', category: 'eat_drink', type: 'value', value_cents: 2000, price_cents: 2000 }),
  });
  const giftBody = await giftRes.json();
  check('Gift creation succeeds', giftRes.status === 201, JSON.stringify(giftBody));
  const giftId = giftBody.id;

  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Submit for review succeeds', submitRes.status === 200, await submitRes.text());

  // ── A real admin account ────────────────────────────────────────────────
  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: adminPasswordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);

  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminLoginBody = await adminLoginRes.json();
  check('Admin login succeeds', adminLoginRes.status === 200 && !!adminLoginBody.token, JSON.stringify(adminLoginBody));
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  // ── Part A: list + detail ───────────────────────────────────────────────
  console.log('\n── Part A: list filter + detail payload ──');

  const listRes = await fetch(`${APP_URL}/api/admin/partners?onboarding_status=in_review`, { headers: adminAuth });
  const listBody = await listRes.json();
  check('GET /partners?onboarding_status=in_review returns this partner', listRes.status === 200 && listBody.some((p) => p.id === partnerId), JSON.stringify(listBody.map((p) => p.id)));

  const detailRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}`, { headers: adminAuth });
  const detail = await detailRes.json();
  check('GET /partners/:id returns onboarding_status=in_review', detail.onboarding_status === 'in_review');
  check('GET /partners/:id returns real onboarding_location with the saved description', detail.onboarding_location?.description_en === 'A great local shop.', JSON.stringify(detail.onboarding_location));
  check('GET /partners/:id returns the real onboarding_gift matching onboarding_gift_id', detail.onboarding_gift?.id === giftId && detail.onboarding_gift?.id === detail.onboarding_gift_id, JSON.stringify(detail.onboarding_gift));

  // ── Part B: approve is genuinely blocked with no verification ──────────
  console.log('\n── Part B: approve blocked without verification, succeeds once verified ──');

  const blockedApproveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const blockedApproveBody = await blockedApproveRes.json();
  check('Approve is rejected (400, not_verified) with neither flag set', blockedApproveRes.status === 400 && blockedApproveBody.error === 'not_verified', JSON.stringify(blockedApproveBody));

  const verifyRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, {
    method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true, verification_note: '[SMOKE TEST] called and confirmed' }),
  });
  const verifyBody = await verifyRes.json();
  check('PATCH /verification saves phone_verified independently', verifyRes.status === 200 && verifyBody.phone_verified === true, JSON.stringify(verifyBody));

  const { data: afterVerify, error: afterVerifyErr } = await supabaseAdmin.from('partners').select('phone_verified, in_person_verified, onboarding_status').eq('id', partnerId).maybeSingle();
  check('DB confirms phone_verified=true, still in_review (verification did NOT change status)', afterVerify?.phone_verified === true && afterVerify?.onboarding_status === 'in_review', afterVerifyErr?.message ?? JSON.stringify(afterVerify));

  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const approveBody = await approveRes.json();
  check('Approve now succeeds once phone_verified is true', approveRes.status === 200 && approveBody.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approveBody));

  const { data: afterApprove } = await supabaseAdmin.from('partners').select('onboarding_status, reviewed_by, reviewed_at, changes_requested_note').eq('id', partnerId).maybeSingle();
  check('DB: onboarding_status = approved_awaiting_payment', afterApprove?.onboarding_status === 'approved_awaiting_payment');
  check('DB: reviewed_by is set to the real admin id', afterApprove?.reviewed_by === adminUser.id, `expected ${adminUser.id}, got ${afterApprove?.reviewed_by}`);
  check('DB: reviewed_at is set', !!afterApprove?.reviewed_at);

  const reApproveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const reApproveBody = await reApproveRes.json();
  check('Re-approving an already-approved business is rejected (400, invalid_status)', reApproveRes.status === 400 && reApproveBody.error === 'invalid_status', JSON.stringify(reApproveBody));

  // ── Part C: request-changes on a SECOND real in_review business ────────
  console.log('\n── Part C: request changes → real note on the business banner → resubmit ──');

  const OWNER2_EMAIL = `admin-review-owner2-${RUN}@example.com`;
  const reg2Res = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Admin Review Owner 2', email: OWNER2_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Admin Review Biz 2', category: 'Eat & Drink',
      address: '2 Review Street, Haarlem', phone: '+31201234568', lat: 52.38, lng: 4.63,
    }),
  });
  const reg2Body = await reg2Res.json();
  const { partnerId: partnerId2, locationId: locationId2, profileId: profileId2 } = reg2Body;
  await supabaseAdmin.auth.admin.updateUserById(profileId2, { email_confirm: true });
  const { data: owner2Session } = await supabaseAnon.auth.signInWithPassword({ email: OWNER2_EMAIL, password: OWNER_PASSWORD });
  const owner2Auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Session.session.access_token}` };
  await fetch(`${APP_URL}/api/business/locations/${locationId2}/profile`, { method: 'PATCH', headers: owner2Auth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }) });
  await fetch(`${APP_URL}/api/business/locations/${locationId2}/lg/gifts`, { method: 'POST', headers: owner2Auth, body: JSON.stringify({ title_nl: '[SMOKE TEST] G2', title_en: '[SMOKE TEST] G2', category: 'eat_drink', type: 'value', value_cents: 1000, price_cents: 1000 }) });
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner2Auth });

  const noNoteRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId2}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  const noNoteBody = await noNoteRes.json();
  check('Request-changes without a note is rejected (400, note_required)', noNoteRes.status === 400 && noNoteBody.error === 'note_required', JSON.stringify(noNoteBody));

  const CHANGES_NOTE = '[SMOKE TEST] Please add a real phone number.';
  const changesRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId2}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: CHANGES_NOTE }) });
  const changesBody = await changesRes.json();
  check('Request-changes with a note succeeds', changesRes.status === 200 && changesBody.onboarding_status === 'changes_required', JSON.stringify(changesBody));
  check('The response echoes the real note', changesBody.changes_requested_note === CHANGES_NOTE);

  // Real check: does the business's own /api/business/me now carry this note?
  const meRes = await fetch(`${APP_URL}/api/business/me`, { headers: owner2Auth });
  const meBody = await meRes.json();
  check('The business account (GET /api/business/me) now sees the real note (what OnboardingBanner.jsx renders)', meBody.onboarding_status === 'changes_required' && meBody.changes_requested_note === CHANGES_NOTE, JSON.stringify(meBody));

  // Real check: business can genuinely resubmit
  const resubmitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner2Auth });
  const resubmitBody = await resubmitRes.json();
  check('The business can genuinely resubmit (changes_required -> in_review again)', resubmitRes.status === 200 && resubmitBody.onboarding_status === 'in_review', JSON.stringify(resubmitBody));

  const { data: afterResubmit } = await supabaseAdmin.from('partners').select('changes_requested_note').eq('id', partnerId2).maybeSingle();
  check('changes_requested_note is cleared on resubmit', afterResubmit?.changes_requested_note === null);

  // ── Part D: reject on a THIRD real in_review business ───────────────────
  console.log('\n── Part D: reject → terminal, cannot resubmit ──');

  const OWNER3_EMAIL = `admin-review-owner3-${RUN}@example.com`;
  const reg3Res = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Admin Review Owner 3', email: OWNER3_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Admin Review Biz 3', category: 'Eat & Drink',
      address: '3 Review Street, Haarlem', phone: '+31201234569', lat: 52.38, lng: 4.63,
    }),
  });
  const reg3Body = await reg3Res.json();
  const { partnerId: partnerId3, locationId: locationId3, profileId: profileId3 } = reg3Body;
  await supabaseAdmin.auth.admin.updateUserById(profileId3, { email_confirm: true });
  const { data: owner3Session } = await supabaseAnon.auth.signInWithPassword({ email: OWNER3_EMAIL, password: OWNER_PASSWORD });
  const owner3Auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${owner3Session.session.access_token}` };
  await fetch(`${APP_URL}/api/business/locations/${locationId3}/profile`, { method: 'PATCH', headers: owner3Auth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }) });
  await fetch(`${APP_URL}/api/business/locations/${locationId3}/lg/gifts`, { method: 'POST', headers: owner3Auth, body: JSON.stringify({ title_nl: '[SMOKE TEST] G3', title_en: '[SMOKE TEST] G3', category: 'eat_drink', type: 'value', value_cents: 1000, price_cents: 1000 }) });
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner3Auth });

  const rejectRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId3}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] Not a real business.' }) });
  const rejectBody = await rejectRes.json();
  check('Reject succeeds', rejectRes.status === 200 && rejectBody.onboarding_status === 'rejected', JSON.stringify(rejectBody));

  const reResubmitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner3Auth });
  const reResubmitBody = await reResubmitRes.json();
  check('A rejected business genuinely CANNOT resubmit (regression check on the existing guard)', reResubmitRes.status === 400 && reResubmitBody.error === 'invalid_status', JSON.stringify(reResubmitBody));

  const rejectOnRejectedRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId3}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  const rejectOnRejectedBody = await rejectOnRejectedRes.json();
  check('Re-rejecting an already-rejected business is rejected (400, invalid_status)', rejectOnRejectedRes.status === 400 && rejectOnRejectedBody.error === 'invalid_status', JSON.stringify(rejectOnRejectedBody));

  // ── Part E: not-found / auth ────────────────────────────────────────────
  console.log('\n── Part E: edge cases ──');
  const fakeId = '00000000-0000-0000-0000-000000000000';
  const notFoundRes = await fetch(`${APP_URL}/api/admin/partners/${fakeId}/approve`, { method: 'POST', headers: adminAuth });
  check('Approving a nonexistent partner returns 404', notFoundRes.status === 404);

  const noAuthRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  check('No admin token -> 401', noAuthRes.status === 401);

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log(`\n${passed} passed, ${failed} failed\n`);
  console.log(`  Test data: admin=${adminUser.id} partner1=${partnerId} partner2=${partnerId2} partner3=${partnerId3}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
