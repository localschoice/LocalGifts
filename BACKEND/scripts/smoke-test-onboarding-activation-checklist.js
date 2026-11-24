/**
 * TASK 5 (Track 04 — Onboarding Admin: Payment + Confirm Go Live) — real
 * end-to-end.
 *
 * This task is UI-only (confirmGoLive itself is TASK 1's, already verified
 * by smoke-test-onboarding-go-live.js) — the one real backend change this
 * task made was extending `getOnboardingReviewDetail()` to also return
 * `subscription`/`latest_paid_invoice`, which the admin checklist UI reads
 * to derive its guard-6 preview and payment-summary row. This script
 * verifies exactly that addition, end-to-end, plus a deliberately-failing
 * guard (unverified) surfacing the right specific error from the real
 * confirmGoLive call.
 *
 * Usage: node scripts/smoke-test-onboarding-activation-checklist.js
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
const OWNER_EMAIL = `checklist-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `checklist-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

let partnerId, locationId, giftId, profileId, adminUser, adminAuth;

async function cleanup() {
  console.log('\n── Cleanup ──');
  try {
    if (profileId) await supabaseAdmin.from('activities').delete().eq('customer_id', profileId);
    if (partnerId) {
      await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
    }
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
  console.log('\n🧪 TASK 5 (Track 04) — Activation checklist payload + Confirm Go Live, real end-to-end\n');

  console.log('── Setup: through to paid_awaiting_activation ──');
  const regBody = await (await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Checklist Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Checklist Biz', category: 'Eat & Drink',
      address: '1 Checklist Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  })).json();
  ({ partnerId, locationId, profileId } = regBody);
  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, { method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }) });
  const giftBody = await (await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Checklist Gift', title_en: '[SMOKE TEST] Checklist Gift', category: 'eat_drink', type: 'value', value_cents: 3000, price_cents: 3000 }),
  })).json();
  giftId = giftBody.id;
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });

  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  adminUser = adminUserRow;
  const adminLoginBody = await (await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) })).json();
  adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  await fetch(`${APP_URL}/api/business/subscription/select-plan`, { method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }) });
  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === partnerId);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  // ── The extended detail payload — the one real backend addition this task made ──
  console.log('\n── GET .../reviews/:partnerId — subscription + invoice fields (TASK 5 addition) ──');
  const detail = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth })).json();
  check('Detail reflects paid_awaiting_activation', detail.partner?.onboarding_status === 'paid_awaiting_activation');
  check('Returns the real subscription row', detail.subscription?.plan_type === 'day_one' && detail.subscription?.status === 'active', JSON.stringify(detail.subscription));
  check('Returns the real latest paid invoice', detail.latest_paid_invoice?.status === 'paid' && detail.latest_paid_invoice?.amount_cents === detail.subscription?.price_cents, JSON.stringify(detail.latest_paid_invoice));
  check('Invoice carries a real Mollie payment id', !!detail.latest_paid_invoice?.mollie_payment_id);
  check('phone_verified is true (checklist guard 4 would derive pass)', detail.partner?.phone_verified === true);
  check('changed_since_submission has no drift (checklist guard 2 would derive pass)', detail.changed_since_submission?.hasChanges === false);

  // ── Deliberately-failing guard: clear verification, confirm real error ──
  console.log('\n── Deliberately-failing guard: not_verified ──');
  await supabaseAdmin.from('partners').update({ phone_verified: false, in_person_verified: false }).eq('id', partnerId);
  const detailUnverified = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth })).json();
  check('Detail now shows both verification flags false (checklist guard 4 would derive fail)', !detailUnverified.partner.phone_verified && !detailUnverified.partner.in_person_verified);

  const failRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const failBody = await failRes.json();
  check('confirmGoLive fails with the specific not_verified error', failRes.status === 400 && failBody.error === 'not_verified', JSON.stringify(failBody));

  // ── Fix it, then a real, eligible Confirm Go Live ────────────────────────
  console.log('\n── Real Confirm Go Live, eligible partner ──');
  await supabaseAdmin.from('partners').update({ phone_verified: true }).eq('id', partnerId);
  const goLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const goLiveBody = await goLiveRes.json();
  check('confirmGoLive succeeds', goLiveRes.status === 200 && goLiveBody.onboarding_status === 'live', JSON.stringify(goLiveBody));

  const detailLive = await (await fetch(`${APP_URL}/api/admin/onboarding/reviews/${partnerId}`, { headers: adminAuth })).json();
  check('A refetch of the detail payload correctly shows live — the UI does not stay stuck on paid_awaiting_activation', detailLive.partner?.onboarding_status === 'live');

  console.log(`\n${passed} passed, ${failed} failed\n`);
}

main()
  .catch((err) => { console.error('FATAL:', err); failed++; })
  .finally(async () => {
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
  });
