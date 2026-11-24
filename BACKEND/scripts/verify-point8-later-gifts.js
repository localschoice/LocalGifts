/**
 * scripts/verify-point8-later-gifts.js
 *
 * Pre-launch 50-point check #8 — "Later Gifts": once a Business is verified
 * and LIVE, do later Gifts receive Gift-only review (not a repeat of full
 * Business onboarding), UNLESS Business verification expires or Business
 * information materially changes?
 *
 * Real end-to-end check against the live dev backend, migration 151
 * applied. Three real businesses, one per scenario:
 *   A. Normal — recently verified, no pending profile change → routine
 *      Gift-only review, escalation_reason null.
 *   B. Verification expired — verification_verified_at backdated 13
 *      months → escalation_reason 'verification_expired'.
 *   C. Material change pending — a real, active
 *      location_profile_change_requests row exists → escalation_reason
 *      'material_change_pending'.
 * Plus the idempotency/refresh behavior: re-publishing after a condition
 * changes updates the SAME review row's escalation_reason rather than
 * creating a second one.
 *
 * Usage: node scripts/verify-point8-later-gifts.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const API = 'http://localhost:3001';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const createdPartnerIds = [];
const createdProfileIds = [];

async function makeLiveBusiness(tag, { verifiedMonthsAgo = 0 } = {}) {
  const ownerEmail = `point8-${tag}-owner-${RUN}@example.com`;
  const password = 'TestPass123!';
  const { data: ownerAuthUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: ownerEmail, password, email_confirm: true, user_metadata: { name: `[SMOKE TEST] Point8 ${tag} Owner` },
  });
  if (authErr) throw authErr;
  createdProfileIds.push(ownerAuthUser.user.id);
  await supabaseAdmin.from('profiles').insert({ id: ownerAuthUser.user.id, name: `[SMOKE TEST] Point8 ${tag} Owner`, email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuthUser.user.id, role: 'partner' });

  const verifiedAt = new Date();
  verifiedAt.setMonth(verifiedAt.getMonth() - verifiedMonthsAgo);

  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Point8 ${tag} Partner ${RUN}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuthUser.user.id, active: true, status: 'active',
    onboarding_status: 'live', phone_verified: true,
    verification_verified_at: verifiedAt.toISOString(),
  }).select().single();
  createdPartnerIds.push(partner.id);

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point8 ${tag} Business ${RUN}`, slug: `smoke-point8-${tag}-${RUN}`,
    category: 'Eat & Drink', description_nl: 'Test.', description_en: 'Test.',
    address: 'Grote Markt 1, Haarlem', active: true, partner_id: partner.id,
    coordinates: { lat: 52.3805, lng: 4.6373 },
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();

  const { data: firstGift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Point8 ${tag} First Gift ${RUN}`, title_en: `[SMOKE TEST] Point8 ${tag} First Gift ${RUN}`,
    category: 'eat_drink', price_cents: 2000, value_cents: 2000, status: 'published',
  }).select().single();
  await supabaseAdmin.from('partners').update({ onboarding_gift_id: firstGift.id }).eq('id', partner.id);
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partner.id, capability: 'gifts', enabled: true });
  const oneYearOut = new Date();
  oneYearOut.setFullYear(oneYearOut.getFullYear() + 1);
  await supabaseAdmin.from('lg_subscriptions').insert({ partner_id: partner.id, status: 'active', plan_type: 'day_one', price_cents: 9900, current_period_end: oneYearOut.toISOString() });

  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: ownerEmail, password });
  if (signInErr) throw signInErr;
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };

  return { partner, location, ownerAuth };
}

async function publishSecondGift(location, ownerAuth, idemKey) {
  const giftRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: `[SMOKE TEST] Second Gift ${idemKey}`, title_en: `[SMOKE TEST] Second Gift ${idemKey}`, category: 'eat_drink', type: 'value', value_cents: 1500, price_cents: 1500 }),
  });
  const gift = await giftRes.json();
  const publishRes = await fetch(`${API}/api/business/locations/${location.id}/lg/gifts/${gift.id}/publish`, {
    method: 'POST', headers: { ...ownerAuth, 'Idempotency-Key': idemKey },
  });
  const publishBody = await publishRes.json();
  return { gift, publishRes, publishBody };
}

async function main() {
  console.log('\n🧪 Pre-launch #8 — Later Gifts (Gift-only review + escalation)\n');

  // ── Scenario A: normal, routine case ────────────────────────────────
  console.log('── Scenario A: recently verified, no pending change → routine review ──');
  const bizA = await makeLiveBusiness('A', { verifiedMonthsAgo: 1 });
  const { publishRes: resA, publishBody: bodyA } = await publishSecondGift(bizA.location, bizA.ownerAuth, `point8-A-${RUN}`);
  check('2nd Gift does not go straight live — pending_review', resA.status === 200 && bodyA.status === 'pending_review', JSON.stringify(bodyA));
  check('escalation_reason is null for a routine case (no escalation)', bodyA.review_request?.escalation_reason === null, JSON.stringify(bodyA.review_request));

  // ── Scenario B: verification expired ────────────────────────────────
  console.log('\n── Scenario B: verification 13 months stale → escalation_reason=verification_expired ──');
  const bizB = await makeLiveBusiness('B', { verifiedMonthsAgo: 13 });
  const { publishRes: resB, publishBody: bodyB } = await publishSecondGift(bizB.location, bizB.ownerAuth, `point8-B-${RUN}`);
  check('2nd Gift does not go straight live — pending_review', resB.status === 200 && bodyB.status === 'pending_review', JSON.stringify(bodyB));
  check('escalation_reason = verification_expired', bodyB.review_request?.escalation_reason === 'verification_expired', JSON.stringify(bodyB.review_request));

  // ── Scenario C: a material profile change is pending ────────────────
  console.log('\n── Scenario C: pending material profile-change request → escalation_reason=material_change_pending ──');
  const bizC = await makeLiveBusiness('C', { verifiedMonthsAgo: 1 });
  await supabaseAdmin.from('location_profile_change_requests').insert({
    location_id: bizC.location.id, partner_id: bizC.partner.id, status: 'pending',
    proposed_fields: { name: `[SMOKE TEST] Point8 C Business ${RUN} (renamed)` },
    previous_fields: { name: bizC.location.name },
  });
  const { publishRes: resC, publishBody: bodyC } = await publishSecondGift(bizC.location, bizC.ownerAuth, `point8-C-${RUN}`);
  check('2nd Gift does not go straight live — pending_review', resC.status === 200 && bodyC.status === 'pending_review', JSON.stringify(bodyC));
  check('escalation_reason = material_change_pending', bodyC.review_request?.escalation_reason === 'material_change_pending', JSON.stringify(bodyC.review_request));

  // ── Refresh behavior: escalation_reason updates on an existing pending request ──
  console.log('\n── Refresh: re-publishing after the material change resolves clears the escalation on the SAME row ──');
  await supabaseAdmin.from('location_profile_change_requests').update({ status: 'approved', resolved_at: new Date().toISOString() }).eq('location_id', bizC.location.id);
  const publishAgainRes = await fetch(`${API}/api/business/locations/${bizC.location.id}/lg/gifts/${bodyC.gift?.id ?? bodyC.review_request.gift_id}/publish`, {
    method: 'POST', headers: { ...bizC.ownerAuth, 'Idempotency-Key': `point8-C-refresh-${RUN}` },
  });
  const publishAgainBody = await publishAgainRes.json();
  check('Re-publish reuses the SAME review request id (no duplicate)', publishAgainBody.review_request?.id === bodyC.review_request.id, JSON.stringify(publishAgainBody.review_request));
  check('escalation_reason cleared back to null now that the profile change resolved', publishAgainBody.review_request?.escalation_reason === null, JSON.stringify(publishAgainBody.review_request));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  for (const partnerId of createdPartnerIds) {
    await supabaseAdmin.from('gift_review_requests').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('location_profile_change_requests').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId);
    const { data: locs } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
    for (const loc of locs ?? []) await supabaseAdmin.from('gifts').delete().eq('location_id', loc.id);
    await supabaseAdmin.from('locations').delete().eq('partner_id', partnerId);
    const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (partnerDelErr) {
      console.log(`  partner ${partnerId} still referenced: ${partnerDelErr.message} — left in place, tagged [SMOKE TEST]`);
    }
  }
  for (const profileId of createdProfileIds) {
    const { error } = await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    if (!error) {
      await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
      await supabaseAdmin.auth.admin.deleteUser(profileId);
    }
  }
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
