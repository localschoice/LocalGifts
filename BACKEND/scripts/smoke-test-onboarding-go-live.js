/**
 * TASK 1 (Tracks 03+04) — Onboarding State Machine Rework, real end-to-end.
 *
 * Drives the FULL rebuilt pipeline against real endpoints/DB rows: self-
 * register -> submit (revision row created) -> admin approve (review row
 * resolved + audit row) -> real Mollie payment -> webhook lands on
 * paid_awaiting_activation (NOT live) -> confirmGoLive fails per-guard until
 * every real guard is satisfied, then succeeds exactly once. Also proves the
 * material-field lock and the activateSubscription idempotency fix.
 *
 * Usage: node scripts/smoke-test-onboarding-go-live.js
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
const OWNER_EMAIL = `go-live-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `go-live-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

let partnerId, locationId, giftId, profileId, adminUser;

async function cleanup() {
  console.log('\n── Cleanup ──');
  try {
    if (partnerId) {
      await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('partner_payout_agreements').delete().eq('partner_id', partnerId);
      await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partnerId);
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
  console.log('\n🧪 TASK 1 (Tracks 03+04) — Onboarding State Machine Rework, real end-to-end\n');

  // ── Setup: self-register through submit-for-review ──────────────────────
  console.log('── Setup: self-register through submit-for-review ──');
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Go Live Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Go Live Biz', category: 'Eat & Drink',
      address: '1 Go Live Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Registration succeeds', regRes.status === 201, JSON.stringify(regBody));
  ({ partnerId, locationId, profileId } = regBody);

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  check('Owner sign-in succeeds', !signInErr, signInErr?.message);
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });
  const giftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Go Live Cadeau', title_en: '[SMOKE TEST] Go Live Gift', category: 'eat_drink', type: 'value', value_cents: 3000, price_cents: 3000 }),
  });
  const giftBody = await giftRes.json();
  check('Gift creation succeeds', giftRes.status === 201, JSON.stringify(giftBody));
  giftId = giftBody.id;

  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Submit for review succeeds', submitRes.status === 200, await submitRes.text());

  // ── Real check: a revision-1 partner_onboarding_reviews row exists ──────
  const { data: reviewRow1 } = await supabaseAdmin.from('partner_onboarding_reviews').select('*').eq('partner_id', partnerId).eq('revision', 1).maybeSingle();
  check('A revision-1 partner_onboarding_reviews row was created', !!reviewRow1, JSON.stringify(reviewRow1));
  check('The row targets business_and_first_gift and is in_review', reviewRow1?.review_target === 'business_and_first_gift' && reviewRow1?.status === 'in_review');
  check('The snapshot captured the real Gift price', reviewRow1?.snapshot?.gift?.price_cents === 3000, JSON.stringify(reviewRow1?.snapshot));

  const { data: submittedAuditRow } = await supabaseAdmin.from('audit_events').select('*').eq('partner_id', partnerId).eq('action', 'onboarding_submitted').maybeSingle();
  check('An onboarding_submitted audit_events row was written', !!submittedAuditRow);

  // ── Admin approval ────────────────────────────────────────────────────
  console.log('\n── Admin approval (resolves the review row + writes audit) ──');
  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUserRow } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  adminUser = adminUserRow;
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) });
  const adminLoginBody = await adminLoginRes.json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  const approveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });
  const approveBody = await approveRes.json();
  check('Admin approve succeeds -> approved_awaiting_payment', approveRes.status === 200 && approveBody.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approveBody));

  const { data: reviewAfterApprove } = await supabaseAdmin.from('partner_onboarding_reviews').select('*').eq('partner_id', partnerId).eq('revision', 1).maybeSingle();
  check('The revision-1 review row is now resolved status=approved', reviewAfterApprove?.status === 'approved', JSON.stringify(reviewAfterApprove));
  check('resolved_by is the real admin id', reviewAfterApprove?.resolved_by === adminUser.id);

  const { data: approvedAuditRow } = await supabaseAdmin.from('audit_events').select('*').eq('partner_id', partnerId).eq('action', 'onboarding_approved').maybeSingle();
  check('An onboarding_approved audit_events row was written', !!approvedAuditRow);

  // ── Material-field lock ──────────────────────────────────────────────
  console.log('\n── Material-field lock (approved_awaiting_payment) ──');
  const lockedProfileRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ name: '[SMOKE TEST] Renamed Biz' }),
  });
  const lockedProfileBody = await lockedProfileRes.json();
  check('Editing a material location field (name) is rejected 409 field_locked', lockedProfileRes.status === 409 && lockedProfileBody.error === 'field_locked' && lockedProfileBody.fields?.includes('name'), JSON.stringify(lockedProfileBody));

  const nonMaterialProfileRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ website: 'https://example.com' }),
  });
  check('Editing a non-material field (website) still succeeds while locked', nonMaterialProfileRes.status === 200, await nonMaterialProfileRes.text());

  const lockedGiftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${giftId}`, {
    method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ price_cents: 5000 }),
  });
  const lockedGiftBody = await lockedGiftRes.json();
  check('Editing a material Gift field (price_cents) is rejected 409 field_locked', lockedGiftRes.status === 409 && lockedGiftBody.error === 'field_locked' && lockedGiftBody.fields?.includes('price_cents'), JSON.stringify(lockedGiftBody));

  // ── Payment: real Mollie test-mode payment, webhook simulated directly ──
  console.log('\n── Payment: select-plan + real webhook ──');
  const planRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, { method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }) });
  const planBody = await planRes.json();
  check('select-plan succeeds once approved_awaiting_payment', planRes.status === 200 && !!planBody.checkoutUrl, JSON.stringify(planBody));

  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === partnerId);
  check('Found the real Mollie payment we just created', !!ourPayment, `partnerId=${partnerId}`);

  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  const { data: partnerAfterPayment } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('partners.onboarding_status = paid_awaiting_activation (NOT live)', partnerAfterPayment?.onboarding_status === 'paid_awaiting_activation', partnerAfterPayment?.onboarding_status);

  const { data: giftStillDraft } = await supabaseAdmin.from('gifts').select('status').eq('id', giftId).maybeSingle();
  check('The onboarding Gift is still NOT published (payment alone does not go live)', giftStillDraft?.status === 'draft', giftStillDraft?.status);

  const { data: locStillInactive } = await supabaseAdmin.from('locations').select('active').eq('id', locationId).maybeSingle();
  check('locations.active is still false (payment alone does not go live)', locStillInactive?.active === false);

  const { data: capBeforeGoLive } = await supabaseAdmin.from('business_capabilities').select('enabled').eq('partner_id', partnerId).eq('capability', 'gifts').maybeSingle();
  check('business_capabilities.gifts is still not granted (payment alone does not grant it)', capBeforeGoLive?.enabled !== true, JSON.stringify(capBeforeGoLive));

  // ── Idempotency: a duplicate webhook delivery must not double-fire ──────
  console.log('\n── Idempotency: duplicate webhook for the SAME payment ──');
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });
  const { data: subRowsAfterDup } = await supabaseAdmin.from('lg_billing_invoices').select('id').eq('partner_id', partnerId);
  check('Only ONE paid invoice was recorded despite two webhook deliveries for the same payment', (subRowsAfterDup ?? []).length === 1, JSON.stringify(subRowsAfterDup));
  const { data: partnerStillAwaiting } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('A second delivery leaves onboarding_status unchanged (still paid_awaiting_activation, not re-processed)', partnerStillAwaiting?.onboarding_status === 'paid_awaiting_activation');

  // ── Confirm Go Live: each guard fails until satisfied, then succeeds ────
  console.log('\n── Confirm Go Live: per-guard failures ──');

  // Guard 6 (subscription active) IS satisfied at this point (webhook already
  // ran); the only guard not yet satisfied naturally is none — every
  // upstream guard already passed by construction of this test's own flow
  // (approved review, verified, valid coordinates, valid gift). Cancel the
  // subscription momentarily to prove guard 6 for real, rather than only
  // trusting the code path.
  await supabaseAdmin.from('lg_subscriptions').update({ status: 'past_due' }).eq('partner_id', partnerId);
  const subGuardRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const subGuardBody = await subGuardRes.json();
  check('confirmGoLive fails with subscription_not_active when subscription is not active', subGuardRes.status === 400 && subGuardBody.error === 'subscription_not_active', JSON.stringify(subGuardBody));
  await supabaseAdmin.from('lg_subscriptions').update({ status: 'active' }).eq('partner_id', partnerId);

  // Guard 1: wrong state entirely.
  await supabaseAdmin.from('partners').update({ onboarding_status: 'in_review' }).eq('id', partnerId);
  const stateGuardRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const stateGuardBody = await stateGuardRes.json();
  check('confirmGoLive fails with not_paid_awaiting_activation from the wrong status', stateGuardRes.status === 400 && stateGuardBody.error === 'not_paid_awaiting_activation', JSON.stringify(stateGuardBody));
  await supabaseAdmin.from('partners').update({ onboarding_status: 'paid_awaiting_activation' }).eq('id', partnerId);

  // Guard 4 (verified): temporarily clear both verification flags.
  await supabaseAdmin.from('partners').update({ phone_verified: false, in_person_verified: false }).eq('id', partnerId);
  const verifyGuardRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const verifyGuardBody = await verifyGuardRes.json();
  check('confirmGoLive fails with not_verified when neither flag is set', verifyGuardRes.status === 400 && verifyGuardBody.error === 'not_verified', JSON.stringify(verifyGuardBody));
  await supabaseAdmin.from('partners').update({ phone_verified: true }).eq('id', partnerId);

  // Pre-launch QA fix (point 11) — Guard 7's payout half and Guard 8 are no
  // longer no-ops (see admin.partners.service.js:confirmGoLive's own doc
  // comment). Fails until the business submits real payout details AND an
  // admin verifies them, and until the partner is `active`.
  const payoutMissingRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const payoutMissingBody = await payoutMissingRes.json();
  check('confirmGoLive fails with payout_not_verified when no payout details exist', payoutMissingRes.status === 400 && payoutMissingBody.error === 'payout_not_verified', JSON.stringify(payoutMissingBody));

  const payoutSubmitRes = await fetch(`${APP_URL}/api/business/payout-details`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ account_holder_name: '[SMOKE TEST] Go Live Owner', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO', agree_to_terms: true }),
  });
  check('Business submits payout details', payoutSubmitRes.status === 200, await payoutSubmitRes.text());

  const payoutPendingRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const payoutPendingBody = await payoutPendingRes.json();
  check('confirmGoLive still fails with payout_not_verified while pending_review', payoutPendingRes.status === 400 && payoutPendingBody.error === 'payout_not_verified', JSON.stringify(payoutPendingBody));

  const payoutVerifyRes = await fetch(`${APP_URL}/api/admin/payouts/${partnerId}/verify`, { method: 'POST', headers: adminAuth });
  check('Admin verifies the payout details', payoutVerifyRes.status === 200, await payoutVerifyRes.text());

  const blockGuardRes1 = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/toggle`, { method: 'PATCH', headers: adminAuth });
  const blockGuardBody1 = await blockGuardRes1.json();
  check('Partner deactivated via the real toggle endpoint', blockGuardRes1.status === 200 && blockGuardBody1.active === false, JSON.stringify(blockGuardBody1));

  const blockedGoLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const blockedGoLiveBody = await blockedGoLiveRes.json();
  check('confirmGoLive fails with business_blocked while partner is deactivated', blockedGoLiveRes.status === 400 && blockedGoLiveBody.error === 'business_blocked', JSON.stringify(blockedGoLiveBody));

  const reactivateRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/toggle`, { method: 'PATCH', headers: adminAuth });
  const reactivateBody = await reactivateRes.json();
  check('Partner reactivated', reactivateRes.status === 200 && reactivateBody.active === true, JSON.stringify(reactivateBody));

  // ── Confirm Go Live: real success ────────────────────────────────────────
  console.log('\n── Confirm Go Live: real success ──');
  const goLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ correlationId: `smoke-${RUN}` }) });
  const goLiveBody = await goLiveRes.json();
  check('confirmGoLive succeeds once every real guard passes', goLiveRes.status === 200 && goLiveBody.onboarding_status === 'live', JSON.stringify(goLiveBody));

  const { data: giftLive } = await supabaseAdmin.from('gifts').select('status').eq('id', giftId).maybeSingle();
  check('The onboarding Gift is now published', giftLive?.status === 'published', giftLive?.status);
  const { data: locLive } = await supabaseAdmin.from('locations').select('active').eq('id', locationId).maybeSingle();
  check('locations.active is now true', locLive?.active === true);
  const { data: capLive } = await supabaseAdmin.from('business_capabilities').select('enabled').eq('partner_id', partnerId).eq('capability', 'gifts').maybeSingle();
  check('business_capabilities.gifts = true', capLive?.enabled === true);

  const { data: activatedAuditRow } = await supabaseAdmin.from('audit_events').select('*').eq('partner_id', partnerId).eq('action', 'onboarding_activated').maybeSingle();
  check('An onboarding_activated audit_events row was written', !!activatedAuditRow);

  // Guard 9: already live.
  const alreadyLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  const alreadyLiveBody = await alreadyLiveRes.json();
  check('Re-confirming an already-live business fails with already_live', alreadyLiveRes.status === 400 && alreadyLiveBody.error === 'already_live', JSON.stringify(alreadyLiveBody));

  // The material-field lock releases once live.
  const unlockedProfileRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, { method: 'PATCH', headers: ownerAuth, body: JSON.stringify({ name: '[SMOKE TEST] Renamed Once Live' }) });
  check('Material fields are editable again once live', unlockedProfileRes.status === 200, await unlockedProfileRes.text());

  console.log(`\n${passed} passed, ${failed} failed\n`);
}

main()
  .catch((err) => { console.error('FATAL:', err); failed++; })
  .finally(async () => {
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
  });
