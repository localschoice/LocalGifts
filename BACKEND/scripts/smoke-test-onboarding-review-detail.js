/**
 * TASK 4 (Track 04 — Onboarding Admin: Reusable Review Detail Template) —
 * real end-to-end.
 *
 * Drives GET /api/admin/onboarding/reviews/:partnerId against a real
 * in_review application, asserts: the submitted snapshot/current-data/Gift
 * details render correctly, a real material-field change between
 * submission and now is correctly flagged, Approve/Request Changes/Reject
 * each genuinely call the real backend (reusing TASK 1's own endpoints,
 * not reimplemented), and a non-in_review status is correctly reflected
 * (no actions expected server-side either — this task's own guard is
 * client-only, already covered by TASK 1's regression suite; this script
 * checks the DATA the client would use to decide that).
 *
 * Usage: node scripts/smoke-test-onboarding-review-detail.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const OWNER_EMAIL = `detail-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `detail-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

let partnerId, locationId, giftId, profileId, adminUser, adminAuth;

async function cleanup() {
  console.log('\n── Cleanup ──');
  try {
    if (profileId) await supabaseAdmin.from('activities').delete().eq('customer_id', profileId);
    if (partnerId) await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
    if (giftId) await supabaseAdmin.from('gifts').delete().eq('id', giftId);
    if (locationId) await supabaseAdmin.from('locations').delete().eq('id', locationId);
    if (partnerId) await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (profileId) {
      await supabaseAdmin.from('profiles').delete().eq('id', profileId);
      await supabaseAdmin.auth.admin.deleteUser(profileId).catch(() => {});
    }
    if (adminUser?.id) await supabaseAdmin.from('admin_users').delete().eq('id', adminUser.id);
    console.log('Cleaned up test data.');
  } catch (err) {
    console.error('Cleanup encountered an error (partial cleanup possible):', err.message);
  }
}

async function main() {
  console.log('\n🧪 TASK 4 (Track 04) — Onboarding Admin Review Detail, real end-to-end\n');

  console.log('── Setup: self-register, submit, admin auth ──');
  const regBody = await (await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Detail Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Detail Biz', category: 'Eat & Drink',
      address: '1 Detail Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  })).json();
  ({ partnerId, locationId, profileId } = regBody);
  check('Registration succeeds', !!partnerId, JSON.stringify(regBody));

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ description_nl: 'Een test.', description_en: 'A test.' }),
  });
  const giftBody = await (await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Detail Cadeau', title_en: '[SMOKE TEST] Detail Gift', category: 'eat_drink', type: 'value', value_cents: 2000, price_cents: 2000 }),
  })).json();
  giftId = giftBody.id;

  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });

  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  adminUser = adminUserRow;
  const adminLoginBody = await (await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) })).json();
  adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  // ── requireAdmin coverage ────────────────────────────────────────────────
  const noAuthRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`);
  check('No admin token -> 401', noAuthRes.status === 401, noAuthRes.status);

  // ── Real detail payload, in_review ──────────────────────────────────────
  console.log('\n── GET /api/admin/onboarding/reviews/:partnerId — in_review ──');
  const detailRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth });
  const detail = await detailRes.json();
  check('Endpoint returns 200', detailRes.status === 200, JSON.stringify(detail).slice(0, 200));
  check('Returns the real partner row', detail.partner?.id === partnerId && detail.partner?.onboarding_status === 'in_review');
  check('Returns the real current location data', detail.location?.name === '[SMOKE TEST] Detail Biz');
  check('Returns the real onboarding Gift', detail.gift?.id === giftId && detail.gift?.price_cents === 2000);
  check('Returns exactly 1 review row (revision 1)', detail.reviews?.length === 1 && detail.reviews[0].revision === 1);
  check('latest_review matches the revision-1 row', detail.latest_review?.id === detail.reviews[0].id);
  check('No drift flagged yet (fresh submission, nothing edited since)', detail.changed_since_submission?.hasChanges === false, JSON.stringify(detail.changed_since_submission));

  // ── A real material-field change between submission and now ────────────
  // in_review is NOT in the locked range yet (TASK 1's lock only starts at
  // approved_awaiting_payment) — so a direct DB edit here simulates the
  // real "business fixed a typo after submitting, before an admin looked"
  // case this task's own brief calls out as the realistic one.
  console.log('\n── A real material-field drift after submission ──');
  await supabaseAdmin.from('gifts').update({ price_cents: 9999 }).eq('id', giftId);
  const detailAfterDrift = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth })).json();
  check('changed_since_submission now flags price_cents', detailAfterDrift.changed_since_submission?.hasChanges === true && detailAfterDrift.changed_since_submission?.gift?.includes('price_cents'), JSON.stringify(detailAfterDrift.changed_since_submission));
  await supabaseAdmin.from('gifts').update({ price_cents: 2000 }).eq('id', giftId); // restore

  // ── Approve — reuses the REAL TASK 1 endpoint, not a mock ───────────────
  console.log('\n── Approve (real backend call) ──');
  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  check('Approve succeeds', approveRes.status === 200, await approveRes.text());

  const detailAfterApprove = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth })).json();
  check('Detail now reflects approved_awaiting_payment', detailAfterApprove.partner?.onboarding_status === 'approved_awaiting_payment');
  check('The revision-1 review row is now resolved status=approved', detailAfterApprove.reviews?.[0]?.status === 'approved');

  // ── A SECOND business — request changes, then reject a THIRD ───────────
  console.log('\n── Request changes (real backend call), separate business ──');
  const reg2Body = await (await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Detail Owner 2', email: `detail-owner2-${RUN}@example.com`, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Detail Biz 2', category: 'Eat & Drink',
      address: '2 Detail Street, Haarlem', phone: '+31201234568', lat: 52.38, lng: 4.63,
    }),
  })).json();
  const { partnerId: partnerId2, locationId: locationId2, profileId: profileId2 } = reg2Body;
  await supabaseAdmin.auth.admin.updateUserById(profileId2, { email_confirm: true });
  const { data: owner2Session } = await supabaseAnon.auth.signInWithPassword({ email: `detail-owner2-${RUN}@example.com`, password: OWNER_PASSWORD });
  const owner2Auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Session.session.access_token}` };
  await fetch(`${APP_URL}/api/business/locations/${locationId2}/profile`, { method: 'PATCH', headers: owner2Auth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }) });
  const gift2Body = await (await fetch(`${APP_URL}/api/business/locations/${locationId2}/lg/gifts`, { method: 'POST', headers: owner2Auth, body: JSON.stringify({ title_nl: '[SMOKE TEST] G2', title_en: '[SMOKE TEST] G2', category: 'eat_drink', type: 'value', value_cents: 1000, price_cents: 1000 }) })).json();
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner2Auth });

  const changesRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId2}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] fix the address' }) });
  check('Request changes succeeds', changesRes.status === 200, await changesRes.text());

  const detail2 = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId2}`, { headers: adminAuth })).json();
  check('Detail reflects changes_required with the real note', detail2.partner?.onboarding_status === 'changes_required' && detail2.partner?.changes_requested_note === '[SMOKE TEST] fix the address');
  check('The review row is resolved status=changes_required', detail2.reviews?.[0]?.status === 'changes_required');

  const rejectRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId2}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  // Not valid from changes_required (only from in_review) — confirms the
  // detail page's own read-only-state logic has real data to react to
  // rather than a client-side assumption.
  check('Reject from changes_required is correctly rejected server-side (400 invalid_status)', rejectRes.status === 400);

  // Cleanup for the second business.
  await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId2);
  await supabaseAdmin.from('gifts').delete().eq('id', gift2Body.id);
  await supabaseAdmin.from('locations').delete().eq('id', locationId2);
  await supabaseAdmin.from('partners').delete().eq('id', partnerId2);
  await supabaseAdmin.from('profiles').delete().eq('id', profileId2);
  await supabaseAdmin.auth.admin.deleteUser(profileId2).catch(() => {});

  console.log(`\n${passed} passed, ${failed} failed\n`);
}

main()
  .catch((err) => { console.error('FATAL:', err); failed++; })
  .finally(async () => {
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
  });
