/**
 * TASK 2 (Track 03 — Business-Facing Flow) — real end-to-end.
 *
 * Drives the full pipeline again (submit -> resubmit -> approve -> pay ->
 * confirmGoLive), this time asserting the TASK 2 additions specifically:
 *   - GET /api/business/me's new fields (onboarding_revision, locked_fields,
 *     notification_locale) at each real stage.
 *   - Each of the 6 onboarding notification events creates exactly ONE
 *     `activities` row even when the underlying transition is fired twice
 *     (the real dedup guarantee — migration 122's partial UNIQUE INDEX on
 *     `dedup_key`, see services/onboardingNotifications.service.js).
 *
 * Does NOT re-derive TASK 1's own guard/state-machine assertions — see
 * scripts/smoke-test-onboarding-go-live.js for those; this script's own
 * completion report notes that script was re-run as a regression check
 * alongside this one.
 *
 * Usage: node scripts/smoke-test-onboarding-business-ui.js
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
const OWNER_EMAIL = `ui-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `ui-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

let partnerId, locationId, giftId, profileId, adminUser;

async function countActivities(type) {
  const { data } = await supabaseAdmin.from('activities').select('id').eq('customer_id', profileId).eq('type', type);
  return (data ?? []).length;
}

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
  console.log('\n🧪 TASK 2 (Track 03) — Business-Facing Flow, real end-to-end\n');

  // ── Setup ────────────────────────────────────────────────────────────
  console.log('── Setup: self-register ──');
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] UI Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] UI Biz', category: 'Eat & Drink',
      address: '1 UI Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Registration succeeds', regRes.status === 201, JSON.stringify(regBody));
  ({ partnerId, locationId, profileId } = regBody);

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  // ── GET /api/business/me before any onboarding activity ────────────────
  const meBefore = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: onboarding_revision is null before any submission', meBefore.onboarding_revision === null, JSON.stringify(meBefore.onboarding_revision));
  check('GET /me: locked_fields are empty in draft', meBefore.locked_fields?.location?.length === 0 && meBefore.locked_fields?.gift?.length === 0, JSON.stringify(meBefore.locked_fields));
  check('GET /me: notification_locale defaults to nl', meBefore.notification_locale === 'nl', meBefore.notification_locale);

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  const giftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] UI Cadeau', title_en: '[SMOKE TEST] UI Gift', category: 'eat_drink', type: 'value', value_cents: 2500, price_cents: 2500 }),
  });
  giftId = (await giftRes.json()).id;

  // ── Submit (revision 1) — notification 1/6 ──────────────────────────────
  console.log('\n── Submit for review — notification 1/6 ──');
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  const meAfterSubmit = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: onboarding_revision is 1 after first submission', meAfterSubmit.onboarding_revision === 1, meAfterSubmit.onboarding_revision);

  // Give the fire-and-forget notification a moment to land (not awaited by
  // the endpoint itself — see onboardingNotifications.service.js's own
  // doc comment on why).
  await new Promise((r) => setTimeout(r, 800));
  check('Exactly one onboarding_submitted activity row exists', (await countActivities('onboarding_submitted')) === 1);

  // ── Admin: request changes -> resubmit (revision 2) — notification 2/6 ──
  console.log('\n── Request changes -> resubmit (revision 2) — notification 2/6 ──');
  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  adminUser = adminUserRow;
  const adminLoginBody = await (await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) })).json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/request-changes`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] Please add more detail.' }) });
  await new Promise((r) => setTimeout(r, 800));
  check('Exactly one onboarding_changes_required activity row exists', (await countActivities('onboarding_changes_required')) === 1);

  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  const meAfterResubmit = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: onboarding_revision is 2 after resubmission', meAfterResubmit.onboarding_revision === 2, meAfterResubmit.onboarding_revision);

  // Firing request-changes a SECOND time (impossible from in_review — but
  // simulate the underlying dedup mechanism directly by re-firing the same
  // notification call to prove the dedup guarantee, since the state machine
  // itself won't let us call request-changes twice on the same revision).
  const { notifyOnboardingEvent } = await import('../services/onboardingNotifications.service.js');
  await notifyOnboardingEvent(partnerId, 'changes_required', { revision: 1, note: '[SMOKE TEST] duplicate fire' });
  check('A duplicate notifyOnboardingEvent call for the SAME revision does not create a second row', (await countActivities('onboarding_changes_required')) === 1);

  // ── Admin approve — notification 3/6 ────────────────────────────────────
  console.log('\n── Admin approve — notification 3/6 ──');
  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  await new Promise((r) => setTimeout(r, 800));
  check('Exactly one onboarding_approved activity row exists', (await countActivities('onboarding_approved')) === 1);

  const meApproved = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: locked_fields.location is populated once approved_awaiting_payment', meApproved.locked_fields?.location?.includes('name'), JSON.stringify(meApproved.locked_fields));
  check('GET /me: locked_fields.gift is populated once approved_awaiting_payment', meApproved.locked_fields?.gift?.includes('price_cents'), JSON.stringify(meApproved.locked_fields));

  // ── Payment — notification 4/6 ───────────────────────────────────────
  console.log('\n── Payment — notification 4/6 ──');
  await fetch(`${APP_URL}/api/business/subscription/select-plan`, { method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }) });
  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === partnerId);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });
  await new Promise((r) => setTimeout(r, 800));
  check('Exactly one onboarding_payment_received activity row exists', (await countActivities('onboarding_payment_received')) === 1);

  // Duplicate webhook delivery for the same payment — TASK 1's own
  // idempotency fix already covers onboarding_status/lg_billing_invoices;
  // this asserts the NOTIFICATION side is equally deduplicated.
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });
  await new Promise((r) => setTimeout(r, 800));
  check('A duplicate webhook delivery does not create a second onboarding_payment_received row', (await countActivities('onboarding_payment_received')) === 1);

  const mePaid = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: onboarding_status = paid_awaiting_activation', mePaid.onboarding_status === 'paid_awaiting_activation', mePaid.onboarding_status);
  check('GET /me: fields are still locked at paid_awaiting_activation', mePaid.locked_fields?.location?.length > 0);

  // ── Locked-field UI: real 409 on the location-profile endpoint ─────────
  console.log('\n── Locked-field 409 (location profile) ──');
  const lockedRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, { method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ name: '[SMOKE TEST] Renamed' }) });
  const lockedBody = await lockedRes.json();
  check('Editing a material location field returns 409 field_locked with a fields array', lockedRes.status === 409 && lockedBody.error === 'field_locked' && Array.isArray(lockedBody.fields), JSON.stringify(lockedBody));

  // ── Confirm Go Live — notification 5/6 (final "live") ───────────────────
  console.log('\n── Confirm Go Live — notification 5/6 ──');
  const goLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  check('confirmGoLive succeeds', goLiveRes.status === 200, await goLiveRes.text());
  await new Promise((r) => setTimeout(r, 800));
  check('Exactly one onboarding_live activity row exists', (await countActivities('onboarding_live')) === 1);

  const meLive = await (await fetch(`${APP_URL}/api/business/me`, { headers: ownerAuth })).json();
  check('GET /me: onboarding_status = live', meLive.onboarding_status === 'live');
  check('GET /me: locked_fields are cleared again once live', meLive.locked_fields?.location?.length === 0 && meLive.locked_fields?.gift?.length === 0, JSON.stringify(meLive.locked_fields));

  const unlockedRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, { method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ name: '[SMOKE TEST] Renamed Once Live' }) });
  check('Editing the previously-locked field succeeds once live', unlockedRes.status === 200, await unlockedRes.text());

  // ── Rejected path — notification 6/6, on a SECOND business ──────────────
  console.log('\n── Rejected path — notification 6/6 (separate business) ──');
  const OWNER2_EMAIL = `ui-owner2-${RUN}@example.com`;
  const reg2Body = await (await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] UI Owner 2', email: OWNER2_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] UI Biz 2', category: 'Eat & Drink',
      address: '2 UI Street, Haarlem', phone: '+31201234568', lat: 52.38, lng: 4.63,
    }),
  })).json();
  const { partnerId: partnerId2, locationId: locationId2, profileId: profileId2 } = reg2Body;
  await supabaseAdmin.auth.admin.updateUserById(profileId2, { email_confirm: true });
  const { data: owner2Session } = await supabaseAnon.auth.signInWithPassword({ email: OWNER2_EMAIL, password: OWNER_PASSWORD });
  const owner2Auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Session.session.access_token}` };
  await fetch(`${APP_URL}/api/business/locations/${locationId2}/profile`, { method: 'PATCH', headers: owner2Auth, body: JSON.stringify({ description_nl: 'Test.', description_en: 'Test.' }) });
  const gift2Body = await (await fetch(`${APP_URL}/api/business/locations/${locationId2}/lg/gifts`, { method: 'POST', headers: owner2Auth, body: JSON.stringify({ title_nl: '[SMOKE TEST] G2', title_en: '[SMOKE TEST] G2', category: 'eat_drink', type: 'value', value_cents: 1000, price_cents: 1000 }) })).json();
  await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: owner2Auth });
  await fetch(`${APP_URL}/api/admin/partners/${partnerId2}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: '[SMOKE TEST] Not eligible.' }) });
  await new Promise((r) => setTimeout(r, 800));
  const { data: activities2 } = await supabaseAdmin.from('activities').select('id').eq('customer_id', profileId2).eq('type', 'onboarding_rejected');
  check('Exactly one onboarding_rejected activity row exists for the rejected business', (activities2 ?? []).length === 1);

  // Cleanup for the second business too.
  await supabaseAdmin.from('activities').delete().eq('customer_id', profileId2);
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
