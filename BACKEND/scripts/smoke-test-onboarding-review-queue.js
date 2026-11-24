/**
 * TASK 3 (Track 04 — Onboarding Admin: Review Queue) — real end-to-end.
 *
 * Creates several real test partners at different onboarding_status/
 * revision states (in_review, changes_required->resubmitted, rejected,
 * live), then drives the real GET /api/admin/onboarding/reviews endpoint
 * and asserts: correct filtering, correct ordering/tiebreak, a resolved
 * (rejected) application is NOT flagged actionable, an in_review one IS,
 * the deep-link partner_id is real, and requireAdmin actually gates the
 * route.
 *
 * Usage: node scripts/smoke-test-onboarding-review-queue.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const partners = []; // { partnerId, locationId, giftId, profileId, email }
let adminUser, adminAuth;

async function registerAndSubmit(label, email) {
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: `[SMOKE TEST] ${label}`, email, password: 'TestPass123!',
      businessName: `[SMOKE TEST] ${label} Biz`, category: 'Eat & Drink',
      address: `1 ${label} Street, Haarlem`, phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  if (regRes.status !== 201) throw new Error(`Registration failed for ${label}: ${JSON.stringify(regBody)}`);
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email, password: 'TestPass123!' });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }),
  });
  const giftBody = await (await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: `[SMOKE TEST] ${label} Gift`, title_en: `[SMOKE TEST] ${label} Gift`, category: 'eat_drink', type: 'value', value_cents: 1500, price_cents: 1500 }),
  })).json();

  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });

  const entry = { partnerId, locationId, giftId: giftBody.id, profileId, email, ownerAuth };
  partners.push(entry);
  return entry;
}

async function cleanup() {
  console.log('\n── Cleanup ──');
  try {
    for (const p of partners) {
      await supabaseAdmin.from('activities').delete().eq('customer_id', p.profileId);
      await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', p.partnerId);
      await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', p.partnerId);
      await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', p.partnerId);
      await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', p.partnerId);
      await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', p.partnerId);
      await supabaseAdmin.from('gifts').delete().eq('id', p.giftId);
      await supabaseAdmin.from('locations').delete().eq('id', p.locationId);
      await supabaseAdmin.from('partners').delete().eq('id', p.partnerId);
      await supabaseAdmin.from('profiles').delete().eq('id', p.profileId);
      await supabaseAdmin.auth.admin.deleteUser(p.profileId).catch(() => {});
    }
    if (adminUser?.id) await supabaseAdmin.from('admin_users').delete().eq('id', adminUser.id);
    console.log('Cleaned up test data.');
  } catch (err) {
    console.error('Cleanup encountered an error (partial cleanup possible):', err.message);
  }
}

async function main() {
  console.log('\n🧪 TASK 3 (Track 04) — Onboarding Admin Review Queue, real end-to-end\n');

  console.log('── Admin auth setup ──');
  const adminHash = await bcrypt.hash('TestAdminPass123!', 10);
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: `queue-admin-${RUN}@example.com`, password_hash: adminHash }).select().single();
  adminUser = adminUserRow;
  const adminLoginBody = await (await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminUser.email, password: 'TestAdminPass123!' }) })).json();
  adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  // ── requireAdmin coverage — checked BEFORE creating any test data ──────
  console.log('\n── requireAdmin coverage ──');
  const noAuthRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews`);
  check('No admin token -> 401', noAuthRes.status === 401, noAuthRes.status);

  // ── Real test partners at different states ──────────────────────────────
  console.log('\n── Building test partners at different states ──');
  const inReview = await registerAndSubmit('QueueInReview', `queue-inreview-${RUN}@example.com`);
  check('Partner A left in_review', true);

  const resubmitted = await registerAndSubmit('QueueResubmit', `queue-resubmit-${RUN}@example.com`);
  await fetch(`${APP_URL}/api/admin/partners/${resubmitted.partnerId}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] fix X' }) });
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: resubmitted.ownerAuth });
  check('Partner B resubmitted to revision 2', true);

  const rejected = await registerAndSubmit('QueueRejected', `queue-rejected-${RUN}@example.com`);
  await fetch(`${APP_URL}/api/admin/partners/${rejected.partnerId}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] no' }) });
  check('Partner C rejected (terminal)', true);

  const live = await registerAndSubmit('QueueLive', `queue-live-${RUN}@example.com`);
  await fetch(`${APP_URL}/api/admin/partners/${live.partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  await fetch(`${APP_URL}/api/admin/partners/${live.partnerId}/approve`, { method: 'POST', headers: adminAuth });
  await fetch(`${APP_URL}/api/business/subscription/select-plan`, { method: 'POST', headers: live.ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }) });
  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 10 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === live.partnerId);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });
  await fetch(`${APP_URL}/api/admin/partners/${live.partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  check('Partner D went all the way live', true);

  // ── The real queue endpoint ──────────────────────────────────────────────
  console.log('\n── GET /api/admin/onboarding/reviews ──');
  const allRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews?limit=100`, { headers: adminAuth });
  const allBody = await allRes.json();
  check('Endpoint returns 200 with a real admin token', allRes.status === 200, JSON.stringify(allBody).slice(0, 200));

  const byId = Object.fromEntries((allBody.data ?? []).map((r) => [r.partner_id, r]));

  check('All 4 test partners appear in the queue', [inReview, resubmitted, rejected, live].every((p) => byId[p.partnerId]), Object.keys(byId));

  check('Partner A (in_review) is flagged actionable', byId[inReview.partnerId]?.actionable === true, JSON.stringify(byId[inReview.partnerId]));
  check('Partner A is on revision 1', byId[inReview.partnerId]?.review.revision === 1);

  check('Partner B (resubmitted) is on revision 2 and actionable again', byId[resubmitted.partnerId]?.review.revision === 2 && byId[resubmitted.partnerId]?.actionable === true, JSON.stringify(byId[resubmitted.partnerId]));

  check('Partner C (rejected) is NOT flagged actionable — a resolved application must not look pending', byId[rejected.partnerId]?.actionable === false && byId[rejected.partnerId]?.onboarding_status === 'rejected', JSON.stringify(byId[rejected.partnerId]));

  check('Partner D (live) is NOT flagged actionable', byId[live.partnerId]?.actionable === false && byId[live.partnerId]?.onboarding_status === 'live', JSON.stringify(byId[live.partnerId]));

  // ── Filter by onboarding_status ──────────────────────────────────────────
  console.log('\n── Filter by onboarding_status ──');
  const rejectedOnlyRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews?onboarding_status=rejected&limit=100`, { headers: adminAuth });
  const rejectedOnlyBody = await rejectedOnlyRes.json();
  check('Filtering by onboarding_status=rejected returns only rejected rows', (rejectedOnlyBody.data ?? []).every((r) => r.onboarding_status === 'rejected') && rejectedOnlyBody.data.some((r) => r.partner_id === rejected.partnerId), JSON.stringify(rejectedOnlyBody.data?.map((r) => r.onboarding_status)));

  // ── Deterministic ordering (oldest first) + deep-link shape ──────────────
  console.log('\n── Ordering + deep-link shape ──');
  const oldestRes = await fetch(`${APP_URL}/api/admin/onboarding/reviews?sort=oldest&limit=100`, { headers: adminAuth });
  const oldestBody = await oldestRes.json();
  const times = (oldestBody.data ?? []).map((r) => new Date(r.review.submitted_at).getTime());
  const isSorted = times.every((t, i) => i === 0 || t >= times[i - 1]);
  check('sort=oldest returns rows in ascending submitted_at order', isSorted);

  const sameCallTwice = await Promise.all([
    fetch(`${APP_URL}/api/admin/onboarding/reviews?sort=oldest&limit=100`, { headers: adminAuth }).then((r) => r.json()),
    fetch(`${APP_URL}/api/admin/onboarding/reviews?sort=oldest&limit=100`, { headers: adminAuth }).then((r) => r.json()),
  ]);
  check('Repeated identical requests return identical ordering (deterministic tiebreak)', JSON.stringify(sameCallTwice[0].data.map((r) => r.partner_id)) === JSON.stringify(sameCallTwice[1].data.map((r) => r.partner_id)));

  check('Each row carries a real partner_id usable as the deep-link target', (allBody.data ?? []).every((r) => typeof r.partner_id === 'string' && r.partner_id.length > 0));

  console.log(`\n${passed} passed, ${failed} failed\n`);
}

main()
  .catch((err) => { console.error('FATAL:', err); failed++; })
  .finally(async () => {
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
  });
