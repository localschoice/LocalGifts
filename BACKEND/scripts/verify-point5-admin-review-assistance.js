/**
 * scripts/verify-point5-admin-review-assistance.js
 *
 * Pre-launch 50-point check, item #5 "Admin review + assistance":
 *   Can Admin: approve / reject / request changes / require a reason for
 *   Changes Required + Reject / directly correct or complete Business
 *   information when needed?
 *
 * Real end-to-end check against the live dev backend (same
 * register->profile->gift->submit->admin pipeline
 * scripts/smoke-test-admin-onboarding-review.js already established),
 * using curl-equivalent fetch calls. Not a browser test — this point is
 * about backend-enforced behavior (what IS and ISN'T required/possible at
 * the API level), which a UI screenshot alone can't prove either way.
 *
 * Usage: node scripts/verify-point5-admin-review-assistance.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();

let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function makeInReviewBusiness(tag) {
  const ownerEmail = `point5-${tag}-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: `[SMOKE TEST] Point5 ${tag} Owner`, email: ownerEmail, password,
      businessName: `[SMOKE TEST] Point5 ${tag} Biz ${RUN}`, category: 'Eat & Drink',
      address: '1 Point5 Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  if (regRes.status !== 201) throw new Error(`register(${tag}) failed: ${JSON.stringify(regBody)}`);
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  if (signInErr) throw new Error(`sign-in(${tag}) failed: ${signInErr.message}`);
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });

  const giftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: `[SMOKE TEST] Cadeau ${tag}`, title_en: `[SMOKE TEST] Gift ${tag}`, category: 'eat_drink', type: 'value', value_cents: 2000, price_cents: 2000 }),
  });
  const giftBody = await giftRes.json();
  const giftId = giftBody.id;

  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  if (submitRes.status !== 200) throw new Error(`submit(${tag}) failed: ${await submitRes.text()}`);

  return { partnerId, locationId, giftId, profileId, ownerEmail };
}

async function main() {
  console.log('\n🧪 Pre-launch #5 — Admin review + assistance\n');

  // ── A real admin account ──────────────────────────────────────────────
  const adminEmail = `point5-admin-${RUN}@example.com`;
  const adminPassword = 'TestAdminPass123!';
  const passwordHash = await bcrypt.hash(adminPassword, 10);
  const { error: adminErr } = await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: passwordHash });
  if (adminErr) throw new Error(`admin create: ${adminErr.message}`);
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const adminLoginBody = await adminLoginRes.json();
  check('Admin login succeeds', adminLoginRes.status === 200 && !!adminLoginBody.token, JSON.stringify(adminLoginBody));
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  const cleanupIds = [];

  // ── 1) Approve works ────────────────────────────────────────────────────
  console.log('\n── approve() ──');
  const biz1 = await makeInReviewBusiness('approve');
  cleanupIds.push(biz1);
  await fetch(`${APP_URL}/api/admin/partners/${biz1.partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${biz1.partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const approveBody = await approveRes.json();
  check('POST /approve succeeds (200) once verified', approveRes.status === 200 && approveBody.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approveBody));

  // ── 2) Request changes REQUIRES a reason ────────────────────────────────
  console.log('\n── requestChanges() reason requirement ──');
  const biz2 = await makeInReviewBusiness('changes');
  cleanupIds.push(biz2);
  const changesNoNoteRes = await fetch(`${APP_URL}/api/admin/partners/${biz2.partnerId}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  const changesNoNoteBody = await changesNoNoteRes.json();
  check('POST /request-changes with NO note is rejected (400, note_required)', changesNoNoteRes.status === 400 && changesNoNoteBody.error === 'note_required', JSON.stringify(changesNoNoteBody));

  const changesWithNoteRes = await fetch(`${APP_URL}/api/admin/partners/${biz2.partnerId}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: 'Please fix the address.' }) });
  const changesWithNoteBody = await changesWithNoteRes.json();
  check('POST /request-changes WITH a note succeeds (200)', changesWithNoteRes.status === 200 && changesWithNoteBody.onboarding_status === 'changes_required', JSON.stringify(changesWithNoteBody));

  // ── 3) Reject now REQUIRES a reason, same bar as request-changes (fixed) ──
  console.log('\n── reject() reason requirement — now enforced, same bar as request-changes ──');
  const biz3 = await makeInReviewBusiness('reject');
  cleanupIds.push(biz3);
  const rejectNoNoteRes = await fetch(`${APP_URL}/api/admin/partners/${biz3.partnerId}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  const rejectNoNoteBody = await rejectNoNoteRes.json();
  check('POST /reject with NO note/reason is now rejected (400, note_required) — fixed, matches request-changes',
    rejectNoNoteRes.status === 400 && rejectNoNoteBody.error === 'note_required', JSON.stringify(rejectNoNoteBody));

  const rejectWithNoteRes = await fetch(`${APP_URL}/api/admin/partners/${biz3.partnerId}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: 'Address could not be verified.' }) });
  const rejectWithNoteBody = await rejectWithNoteRes.json();
  check('POST /reject WITH a reason succeeds (200)', rejectWithNoteRes.status === 200 && rejectWithNoteBody.onboarding_status === 'rejected', JSON.stringify(rejectWithNoteBody));
  const { data: rejectedRow } = await supabaseAdmin.from('partners').select('changes_requested_note').eq('id', biz3.partnerId).maybeSingle();
  check('DB confirms the real reason was recorded', rejectedRow?.changes_requested_note === 'Address could not be verified.', JSON.stringify(rejectedRow));

  // ── 4) Can admin directly correct/complete Business information? ───────
  console.log('\n── Can admin directly edit Business (location) / Gift data while in_review? ──');
  const biz4 = await makeInReviewBusiness('edit');
  cleanupIds.push(biz4);

  const correctedName = `[SMOKE TEST] Point5 edit Biz ${RUN} (corrected by admin)`;
  const editLocationRes = await fetch(`${APP_URL}/api/admin/locations/${biz4.locationId}`, {
    method: 'PUT', headers: adminAuth, body: JSON.stringify({ name: correctedName }),
  });
  const editLocationBody = await editLocationRes.json();
  check('PUT /api/admin/locations/:id (generic admin location editor) accepts a name correction (200)',
    editLocationRes.status === 200 && editLocationBody.name === correctedName, `status=${editLocationRes.status} body=${JSON.stringify(editLocationBody)}`);

  const editGiftRes = await fetch(`${APP_URL}/api/admin/give/gifts/${biz4.giftId}`, {
    method: 'PATCH', headers: adminAuth, body: JSON.stringify({ price_cents: 2500 }),
  });
  const editGiftBody = await editGiftRes.json();
  check('PATCH /api/admin/give/gifts/:id (Give Admin base-fields editor) accepts a price correction while the Gift is still onboarding-draft (200)',
    editGiftRes.status === 200, `status=${editGiftRes.status} body=${JSON.stringify(editGiftBody)}`);

  console.log(`\n── Summary ──\n  ${passed} passed, ${failed} failed\n`);

  // ── Cleanup: everything this script created ─────────────────────────────
  console.log('Cleaning up test data…');
  for (const biz of cleanupIds) {
    await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', biz.partnerId);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', biz.partnerId);
    await supabaseAdmin.from('audit_events').delete().eq('partner_id', biz.partnerId);
    if (biz.giftId) await supabaseAdmin.from('gifts').delete().eq('id', biz.giftId);
    await supabaseAdmin.from('locations').delete().eq('id', biz.locationId);
    await supabaseAdmin.from('partners').delete().eq('id', biz.partnerId);
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', biz.profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', biz.profileId);
    await supabaseAdmin.auth.admin.deleteUser(biz.profileId);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleaned up.\n');

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
