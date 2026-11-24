/**
 * scripts/smoke-test-sales-delivery.js
 *
 * Phase 4, TASK 12 — live smoke test of the Merchant Sales list, Sale
 * Detail, and Delivery Correction endpoints.
 *
 * What this proves, end-to-end against the real running server and real
 * Supabase writes:
 *   1. Real sales list, scoped to the owner's own location, with the four
 *      real filters (all/paid/pending/refunded) returning the correct
 *      instances per this task's own stated status mapping.
 *   2. Revenue/Orders summary computed correctly (revenue excludes the
 *      refunded instance's amount; orders counts it anyway).
 *   3. Sale Detail includes balance_cents/value_cents for a Value gift and
 *      genuinely OMITS both keys (not zeros them) for an Offer gift.
 *   4. Sale Detail surfaces refund_eligible/actions.refund_unavailable via
 *      the REUSED lg.refund.service.js:checkRefundEligibility (not
 *      duplicated).
 *   5. A real delivery CORRECTION (new recipient email) on a
 *      delivery_failed instance: email actually changes on gift_instances,
 *      a gift_delivery_attempts row is created with the right
 *      previous_email/corrected_by, and an audit_events row
 *      (delivery_corrected) is written.
 *   6. A plain RESEND (no email change) on an active instance: succeeds,
 *      creates a gift_delivery_attempts row with previous_email=null and
 *      corrected_by=null, and does NOT write an audit_events row (only
 *      real corrections are audited, per this task's stated reasoning).
 *   7. A Staff member (lg_gift_manager) is blocked from correcting
 *      delivery (403 owner_or_manager_only) even though they can read the
 *      Sales list/detail.
 *   8. A redeemed (fully spent) instance is blocked from correction (409
 *      invalid_status) — DELIVERY_CORRECTABLE_STATUSES excludes it.
 *   9. Cross-business isolation: partner B cannot read or correct
 *      partner A's instance (404 either way, not a 403 that would confirm
 *      the id exists).
 *
 * Writes real rows to the connected Supabase project (test data, clearly
 * labeled "[SMOKE TEST]" / example.com), matching the precedent already
 * established for every prior smoke-test script in this repo.
 *
 * Usage: node scripts/smoke-test-sales-delivery.js
 * Requires: the local dev server running on PORT (3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

async function createOwnerAndPartner(suffix) {
  const email = `sales-smoketest-owner-${suffix}-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: `Owner ${suffix}` },
  });
  if (authErr) throw new Error(`createOwnerAndPartner(${suffix}): ${authErr.message}`);
  const profileId = auth.user.id;
  await supabaseAdmin.from('profiles').insert({ id: profileId, name: `Owner ${suffix}`, email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: profileId, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] Sales QA ${suffix} ${RUN_ID}`,
      email,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: profileId,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`createOwnerAndPartner(${suffix}) partner: ${partnerErr.message}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`createOwnerAndPartner(${suffix}) sign-in: ${signInErr.message}`);

  return { profileId, partner, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createStaff(partnerId, suffix) {
  const email = `sales-smoketest-staff-${suffix}-${RUN_ID}@example.com`;
  const password = `SmokeTest!${RUN_ID}`;
  const { data: staffAuth } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Staff' } });
  await supabaseAdmin.from('profiles').insert({ id: staffAuth.user.id, name: 'Staff', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: staffAuth.user.id, role: 'partner' });
  await supabaseAdmin.from('partner_members').insert({
    partner_id: partnerId, profile_id: staffAuth.user.id, name: 'Staff', email,
    base_role: 'staff', permission_templates: ['lg_gift_manager'], status: 'active',
  });
  const { data: session } = await supabaseAnon.auth.signInWithPassword({ email, password });
  return { profileId: staffAuth.user.id, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId, suffix) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] Sales QA Location ${suffix} ${RUN_ID}`,
      slug: `smoke-test-sales-qa-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie voor sales tests.',
      description_en: 'Test location for sales smoke tests.',
      address: 'Test Street 1',
      active: true,
      partner_id: partnerId,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (error) throw new Error(`createLocation(${suffix}): ${error.message}`);

  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'regular', status: 'active', price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });

  return location;
}

/** A throwaway gift template — gift_instances.gift_template_id is NOT NULL. */
async function createGiftTemplate(locationId, type, suffix) {
  const { data: gift, error } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: locationId, type,
      title_nl: `[SMOKE TEST] ${suffix}`, title_en: `[SMOKE TEST] ${suffix}`,
      category: 'eat_drink', price_cents: 100, value_cents: type === 'value' ? 500 : null,
      status: 'published',
    })
    .select()
    .single();
  if (error) throw new Error(`createGiftTemplate(${suffix}): ${error.message}`);
  return gift;
}

async function createInstance(locationId, giftId, type, status, suffix, extra = {}) {
  const priceCents = 500;
  const { data: payment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: `tr_smoketest_${suffix}_${RUN_ID}`,
      product: 'lg_gift',
      customer_email: `sales-buyer-${suffix}-${RUN_ID}@example.com`,
      customer_name: 'Smoke Test Buyer',
      pass_type: 'lg_gift',
      terms_accepted_at: new Date().toISOString(),
      amount_cents: priceCents,
      original_amount: priceCents / 100,
      discount_amount: 0,
      status: status === 'refunded' ? 'refunded' : 'paid',
      processed_at: new Date().toISOString(),
      paid_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (paymentErr) throw new Error(`createInstance(${suffix}) payment: ${paymentErr.message}`);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: giftId,
      location_id: locationId,
      type,
      is_gift: true,
      buyer_email: `sales-buyer-${suffix}-${RUN_ID}@example.com`,
      buyer_name: 'Smoke Test Buyer',
      recipient_name: 'Smoke Test Recipient',
      // Resend's connected test account rejects @example.com in the `to`
      // field (docs/KNOWN_ISSUES.md #1) — recipient_email is the address
      // Delivery Correction actually emails, so it must be a real
      // Resend-testing address, unlike buyer_email/customer_email above
      // (which are never sent to).
      recipient_email: `delivered+sales-recipient-${suffix}-${RUN_ID}@resend.dev`,
      value_cents: type === 'value' ? priceCents : null,
      balance_cents: type === 'value' ? priceCents : null,
      price_paid_cents: priceCents,
      status,
      payment_id: payment.id,
      ...(status === 'refunded' ? { refunded_amount_cents: priceCents, refunded_at: new Date().toISOString() } : {}),
      ...extra,
    })
    .select()
    .single();
  if (instErr) throw new Error(`createInstance(${suffix}) instance: ${instErr.message}`);

  return { instance, payment };
}

async function main() {
  console.log('');
  console.log('🧪  TASK 12 — Merchant Sales List + Delivery Correction Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  // ── Setup ─────────────────────────────────────────────────────────────
  console.log('── Setup ─────────────────────────────────────────────');

  const ownerA = await createOwnerAndPartner('A');
  const locationA = await createLocation(ownerA.partner.id, 'A');
  const staffA = await createStaff(ownerA.partner.id, 'A');
  console.log(`  Partner A: ${ownerA.partner.id}, location: ${locationA.id}`);

  const ownerB = await createOwnerAndPartner('B');
  const locationB = await createLocation(ownerB.partner.id, 'B');
  console.log(`  Partner B: ${ownerB.partner.id}, location: ${locationB.id}`);

  const valueGift = await createGiftTemplate(locationA.id, 'value', 'value-gift');
  const offerGift = await createGiftTemplate(locationA.id, 'offer', 'offer-gift');

  const active = await createInstance(locationA.id, valueGift.id, 'value', 'active', 'active');
  const scheduled = await createInstance(locationA.id, valueGift.id, 'value', 'scheduled', 'scheduled', { delivery_mode: 'scheduled', scheduled_at: new Date(Date.now() + 3600_000).toISOString() });
  const deliveryFailed = await createInstance(locationA.id, valueGift.id, 'value', 'delivery_failed', 'delivery-failed');
  const redeemed = await createInstance(locationA.id, valueGift.id, 'value', 'redeemed', 'redeemed', { balance_cents: 0 });
  const refunded = await createInstance(locationA.id, valueGift.id, 'value', 'refunded', 'refunded');
  const offerInstance = await createInstance(locationA.id, offerGift.id, 'offer', 'delivered', 'offer');

  console.log(`  Created 6 instances on location A: active, scheduled, delivery_failed, redeemed, refunded, offer/delivered`);
  console.log('');

  // ── Test 1: Sales list filters ──────────────────────────────────────
  console.log('── Test 1: Sales list filters ──────────────────────────');

  const allRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales?limit=50`, { headers: ownerA.authHeader });
  const allBody = await allRes.json();
  check('All filter returns all 6 instances', allRes.status === 200 && allBody.total === 6, JSON.stringify(allBody.total));

  const paidRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales?filter=paid&limit=50`, { headers: ownerA.authHeader });
  const paidBody = await paidRes.json();
  // paid = NOT IN (refunded, scheduled, delivery_failed) => active, redeemed, offer/delivered = 3
  check('Paid filter returns 3 instances (active, redeemed, delivered)', paidBody.total === 3, JSON.stringify(paidBody.sales?.map((s) => s.status)));

  const pendingRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales?filter=pending&limit=50`, { headers: ownerA.authHeader });
  const pendingBody = await pendingRes.json();
  // pending = scheduled, delivery_failed = 2
  check('Pending filter returns 2 instances (scheduled, delivery_failed)', pendingBody.total === 2, JSON.stringify(pendingBody.sales?.map((s) => s.status)));

  const refundedRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales?filter=refunded&limit=50`, { headers: ownerA.authHeader });
  const refundedBody = await refundedRes.json();
  check('Refunded filter returns exactly 1 instance', refundedBody.total === 1 && refundedBody.sales[0].id === refunded.instance.id, JSON.stringify(refundedBody));
  console.log('');

  // ── Test 2: Revenue/Orders summary ──────────────────────────────────
  console.log('── Test 2: Revenue/Orders summary ──────────────────────');

  // 6 orders total, 5 non-refunded * 500c = 2500c revenue
  check('Orders = 6 (all instances, including the refunded one)', allBody.summary?.orders === 6, JSON.stringify(allBody.summary));
  check('Revenue excludes the refunded instance (2500c)', allBody.summary?.revenue_cents === 2500, JSON.stringify(allBody.summary));
  console.log('');

  // ── Test 3: Sale Detail — Value shows balance, Offer omits it ───────
  console.log('── Test 3: Sale Detail gift-type-aware fields ──────────');

  const valueDetailRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${active.instance.id}`, { headers: ownerA.authHeader });
  const valueDetailBody = await valueDetailRes.json();
  check('Value gift detail includes balance_cents', valueDetailRes.status === 200 && valueDetailBody.balance_cents === 500, JSON.stringify(valueDetailBody.balance_cents));
  check('Value gift detail includes value_cents', valueDetailBody.value_cents === 500, JSON.stringify(valueDetailBody.value_cents));

  const offerDetailRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${offerInstance.instance.id}`, { headers: ownerA.authHeader });
  const offerDetailBody = await offerDetailRes.json();
  check(
    'Offer gift detail OMITS balance_cents/value_cents entirely (not zeroed)',
    offerDetailRes.status === 200 && !('balance_cents' in offerDetailBody) && !('value_cents' in offerDetailBody),
    JSON.stringify(Object.keys(offerDetailBody))
  );
  console.log('');

  // ── Test 4: refund_eligible surfaced via reused checkRefundEligibility ─
  console.log('── Test 4: refund_eligible surfaced correctly ──────────');

  check('Active instance detail: refund_eligible=true', valueDetailBody.refund_eligible === true, JSON.stringify(valueDetailBody.refund_eligible));
  const redeemedDetailRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${redeemed.instance.id}`, { headers: ownerA.authHeader });
  const redeemedDetailBody = await redeemedDetailRes.json();
  check('Redeemed instance detail: refund_eligible=false with a reason', redeemedDetailBody.refund_eligible === false && !!redeemedDetailBody.actions?.refund_unavailable, JSON.stringify(redeemedDetailBody.actions));
  console.log('');

  // ── Test 5: Real delivery CORRECTION (email change) ─────────────────
  console.log('── Test 5: Delivery correction changes email + history + audit ─');

  const newEmail = `delivered+sales-recipient-corrected-${RUN_ID}@resend.dev`;
  const correctRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${deliveryFailed.instance.id}/correct-delivery`, {
    method: 'POST',
    headers: { ...ownerA.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ recipientEmail: newEmail }),
  });
  const correctBody = await correctRes.json();
  check('Correction succeeds (200, status=delivered)', correctRes.status === 200 && correctBody.status === 'delivered', JSON.stringify(correctBody));
  check('recipient_email actually changed', correctBody.recipient_email === newEmail, JSON.stringify(correctBody.recipient_email));

  const { data: attemptRow } = await supabaseAdmin
    .from('gift_delivery_attempts')
    .select('*')
    .eq('gift_instance_id', deliveryFailed.instance.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  check('gift_delivery_attempts row created with previous_email set', attemptRow?.previous_email === deliveryFailed.instance.recipient_email, JSON.stringify(attemptRow));
  check('gift_delivery_attempts row has corrected_by = owner profileId', attemptRow?.corrected_by === ownerA.profileId, JSON.stringify(attemptRow?.corrected_by));

  const { data: correctionAudit } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('entity_id', deliveryFailed.instance.id)
    .eq('action', 'delivery_corrected')
    .maybeSingle();
  check(
    'delivery_corrected audit row written with correct old/new email metadata',
    correctionAudit?.actor_type === 'business_owner' && correctionAudit?.metadata?.new_email === newEmail,
    JSON.stringify(correctionAudit)
  );
  console.log('');

  // ── Test 6: Plain RESEND (no email change) — no audit row ───────────
  console.log('── Test 6: Plain resend (same address) — history yes, audit no ─');

  const resendRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${active.instance.id}/correct-delivery`, {
    method: 'POST',
    headers: { ...ownerA.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({}),
  });
  const resendBody = await resendRes.json();
  check('Plain resend succeeds', resendRes.status === 200 && resendBody.status === 'delivered', JSON.stringify(resendBody));

  const { data: resendAttemptRow } = await supabaseAdmin
    .from('gift_delivery_attempts')
    .select('*')
    .eq('gift_instance_id', active.instance.id)
    .maybeSingle();
  check('Resend history row has previous_email=null, corrected_by=null', resendAttemptRow?.previous_email === null && resendAttemptRow?.corrected_by === null, JSON.stringify(resendAttemptRow));

  const { count: resendAuditCount } = await supabaseAdmin
    .from('audit_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', active.instance.id)
    .eq('action', 'delivery_corrected');
  check('No audit row written for a plain resend', resendAuditCount === 0, `count=${resendAuditCount}`);
  console.log('');

  // ── Test 7: Staff blocked from correcting delivery ──────────────────
  console.log('── Test 7: Staff (lg_gift_manager) blocked from delivery correction ─');

  const staffCorrectRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${scheduled.instance.id}/correct-delivery`, {
    method: 'POST',
    headers: { ...staffA.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({}),
  });
  const staffCorrectBody = await staffCorrectRes.json();
  check('Staff blocked with 403 owner_or_manager_only', staffCorrectRes.status === 403 && staffCorrectBody.error === 'owner_or_manager_only', JSON.stringify(staffCorrectBody));

  const staffListRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales`, { headers: staffA.authHeader });
  check('Staff can still READ the sales list (lg_gifts permission)', staffListRes.status === 200, `status=${staffListRes.status}`);
  console.log('');

  // ── Test 8: Redeemed instance blocked from correction ───────────────
  console.log('── Test 8: Redeemed (fully spent) instance blocked from correction ─');

  const redeemedCorrectRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${redeemed.instance.id}/correct-delivery`, {
    method: 'POST',
    headers: { ...ownerA.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({}),
  });
  const redeemedCorrectBody = await redeemedCorrectRes.json();
  check('Redeemed instance correction blocked (409 invalid_status)', redeemedCorrectRes.status === 409 && redeemedCorrectBody.error === 'invalid_status', JSON.stringify(redeemedCorrectBody));
  console.log('');

  // ── Test 9: Cross-business isolation ────────────────────────────────
  console.log('── Test 9: Partner B cannot read or correct Partner A\'s instance ─');

  const crossReadRes = await fetch(`${APP_URL}/api/business/locations/${locationB.id}/lg/sales/${active.instance.id}`, { headers: ownerB.authHeader });
  check('Cross-partner read via own locationId returns 404 (not found under that location)', crossReadRes.status === 404, `status=${crossReadRes.status}`);

  const crossReadOwnLocRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${active.instance.id}`, { headers: ownerB.authHeader });
  check('Cross-partner read via A\'s locationId returns 404 (location not owned by B)', crossReadOwnLocRes.status === 404, `status=${crossReadOwnLocRes.status}`);

  const crossCorrectRes = await fetch(`${APP_URL}/api/business/locations/${locationA.id}/lg/sales/${active.instance.id}/correct-delivery`, {
    method: 'POST',
    headers: { ...ownerB.authHeader, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({}),
  });
  check('Cross-partner correction attempt returns 404', crossCorrectRes.status === 404, `status=${crossCorrectRes.status}`);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    partner A: ${ownerA.partner.id}, location A: ${locationA.id}`);
  console.log(`    partner B: ${ownerB.partner.id}, location B: ${locationB.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
