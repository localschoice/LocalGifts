/**
 * scripts/verify-more.mjs — TASK 15 real end-to-end verification.
 *
 * Mirrors this app's own src/services/api.ts additions (profileApi,
 * teamApi, redeemPinManagementApi, payoutsApi, notificationPreferencesApi,
 * reviewsApi, settingsApi) exactly — same pattern as every prior
 * verify-*.mjs script (can't import api.ts directly, the `@/` alias only
 * resolves inside Next's own build).
 *
 * Usage: node scripts/verify-more.mjs
 * Requires: BACKEND dev server running on NEXT_PUBLIC_API_URL (3001).
 */
import { readFileSync } from 'fs';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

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

const RUN_ID = Date.now();
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const supabaseAnon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const OWNER_PASSWORD = `VerifyTest!${RUN_ID}`;

async function createOwnerAndPartner() {
  const email = `delivered+lg-more-verify-owner-${RUN_ID}@resend.dev`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: OWNER_PASSWORD, email_confirm: true, user_metadata: { name: 'More Verify Owner' },
  });
  if (authErr) throw new Error(`createOwnerAndPartner: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: auth.user.id, name: 'More Verify Owner', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: auth.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] LG More Frontend Verify ${RUN_ID}`,
      email,
      referral_code: crypto.randomBytes(6).toString('hex'),
      dashboard_token: crypto.randomBytes(32).toString('hex'),
      profile_id: auth.user.id,
      active: true,
      status: 'active',
    })
    .select()
    .single();
  if (partnerErr) throw new Error(`createOwnerAndPartner partner: ${partnerErr.message}`);

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password: OWNER_PASSWORD });
  if (signInErr) throw new Error(`createOwnerAndPartner sign-in: ${signInErr.message}`);

  return { profileId: auth.user.id, email, partner, headers: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId) {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG More Frontend Verify Location ${RUN_ID}`,
      slug: `lg-more-frontend-verify-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true, partner_id: partnerId,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (error) throw new Error(`createLocation: ${error.message}`);
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  return location;
}

/** A submitted review row, direct-inserted (the recipient-side submit flow isn't this task's scope). */
async function createSubmittedReview(locationId, partnerId) {
  const { data: gift } = await supabaseAdmin
    .from('gifts')
    .insert({ location_id: locationId, type: 'value', title_nl: '[SMOKE TEST]', title_en: '[SMOKE TEST]', category: 'eat_drink', price_cents: 100, value_cents: 500, status: 'published' })
    .select().single();
  const { data: payment } = await supabaseAdmin
    .from('payments')
    .insert({ mollie_payment_id: `tr_moreverify_${RUN_ID}`, product: 'lg_gift', customer_email: `delivered+lg-more-verify-buyer-${RUN_ID}@resend.dev`, customer_name: 'Buyer', pass_type: 'lg_gift', terms_accepted_at: new Date().toISOString(), amount_cents: 500, original_amount: 5, discount_amount: 0, status: 'paid', processed_at: new Date().toISOString(), paid_at: new Date().toISOString() })
    .select().single();
  const { data: instance } = await supabaseAdmin
    .from('gift_instances')
    .insert({ gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12), secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: gift.id, location_id: locationId, type: 'value', buyer_email: 'x@resend.dev', value_cents: 500, balance_cents: 0, price_paid_cents: 500, status: 'redeemed', payment_id: payment.id })
    .select().single();
  const { error } = await supabaseAdmin.from('gift_reviews').insert({
    gift_instance_id: instance.id, location_id: locationId, review_token: crypto.randomBytes(12).toString('hex'),
    invite_sent_at: new Date().toISOString(), submitted_at: new Date().toISOString(),
    price_quality_rating: 5, category_quality_rating: 4, service_rating: 5, overall_rating: 4, would_recommend: true,
  });
  if (error) throw new Error(`createSubmittedReview: ${error.message}`);
}

async function main() {
  console.log('\n🧪  TASK 15 — Real More Pages End-to-End Verification\n');

  const owner = await createOwnerAndPartner();
  const location = await createLocation(owner.partner.id);
  await createSubmittedReview(location.id, owner.partner.id);
  console.log(`  Created owner/partner: ${owner.partner.id}, location: ${location.id}`);

  // ── Reviews (Gap 1 — new endpoint) ──────────────────────────────────────
  console.log('\n── Reviews (new endpoint, Gap 1) ────────────────────────');
  const reviewsRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/reviews`, { headers: owner.headers });
  check('Reviews list returns the real submitted review', reviewsRes.status === 200 && reviewsRes.data.total === 1, JSON.stringify(reviewsRes.data));
  check('Reviews summary computes average_rating correctly', reviewsRes.data.summary?.average_rating === 4, JSON.stringify(reviewsRes.data.summary));

  // ── Profile ──────────────────────────────────────────────────────────
  console.log('\n── Profile ───────────────────────────────────────────');
  const getProfileRes = await axios.get(`${API}/api/business/locations/${location.id}/profile`, { headers: owner.headers });
  check('GET profile succeeds', getProfileRes.status === 200 && getProfileRes.data.name?.includes('More Frontend Verify'), JSON.stringify(getProfileRes.data.name));

  const patchProfileRes = await axios.patch(
    `${API}/api/business/locations/${location.id}/profile`,
    { website: 'https://example.com', contact: { phone: '+31201234567', email: 'hi@example.com' }, opening_hours: { monday: '09:00-17:00', tuesday: '09:00-17:00' } },
    { headers: owner.headers }
  );
  check('PATCH profile succeeds and reflects the new website/contact/opening_hours', patchProfileRes.status === 200 && patchProfileRes.data.website === 'https://example.com' && patchProfileRes.data.contact?.phone === '+31201234567' && patchProfileRes.data.opening_hours?.monday === '09:00-17:00', JSON.stringify({ website: patchProfileRes.data.website, contact: patchProfileRes.data.contact, opening_hours: patchProfileRes.data.opening_hours }));

  // ── Team ─────────────────────────────────────────────────────────────
  console.log('\n── Team ──────────────────────────────────────────────');
  const listTeamRes = await axios.get(`${API}/api/business/team`, { headers: owner.headers });
  check('Team list includes the synthetic Owner row', listTeamRes.status === 200 && listTeamRes.data.members?.[0]?.base_role === 'owner', JSON.stringify(listTeamRes.data.members?.[0]));

  const inviteRes = await axios.post(
    `${API}/api/business/team/invite`,
    { name: 'Verify Staff', email: `verify-staff-${RUN_ID}@example.com`, base_role: 'staff', permission_templates: ['lg_gift_manager'] },
    { headers: owner.headers }
  );
  check('Invite succeeds', inviteRes.status === 201 && inviteRes.data.member?.status === 'invited', JSON.stringify(inviteRes.data));

  const removeRes = await axios.delete(`${API}/api/business/team/${inviteRes.data.member.id}`, { headers: owner.headers });
  check('Remove succeeds', removeRes.status === 200 && removeRes.data.status === 'removed', JSON.stringify(removeRes.data));

  // ── Redeem PIN management (Gap 2) ───────────────────────────────────
  console.log('\n── Redeem PIN management (Gap 2, new frontend for existing backend) ─');
  const metaBeforeRes = await axios.get(`${API}/api/business/locations/${location.id}/redeem-pin`, { headers: owner.headers });
  check('Metadata shows has_pin=false before any PIN exists', metaBeforeRes.status === 200 && metaBeforeRes.data.has_pin === false, JSON.stringify(metaBeforeRes.data));

  const rotateRes = await axios.post(`${API}/api/business/locations/${location.id}/redeem-pin`, {}, { headers: owner.headers });
  check('Generate returns a real one-time plaintext PIN', rotateRes.status === 200 && /^\d{6}$/.test(rotateRes.data.pin), JSON.stringify(rotateRes.data));

  const metaAfterRes = await axios.get(`${API}/api/business/locations/${location.id}/redeem-pin`, { headers: owner.headers });
  check('Metadata now shows has_pin=true, no plaintext leaked', metaAfterRes.data.has_pin === true && !('pin' in metaAfterRes.data), JSON.stringify(metaAfterRes.data));

  // ── Payouts ──────────────────────────────────────────────────────────
  console.log('\n── Payouts ───────────────────────────────────────────');
  const payoutDetailsRes = await axios.get(`${API}/api/business/payout-details`, { headers: owner.headers });
  check('GET payout-details succeeds (verification_status=missing, no bank details yet)', payoutDetailsRes.status === 200 && payoutDetailsRes.data.verification_status === 'missing', JSON.stringify(payoutDetailsRes.data));

  const patchPayoutRes = await axios.patch(
    `${API}/api/business/payout-details`,
    { account_holder_name: 'Verify Owner', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', agree_to_terms: true },
    { headers: owner.headers }
  );
  // PATCH's own response shape is { details, agreement } (no top-level
  // verification_status, unlike GET's { details, verification_status })
  // — the frontend never reads this mutation's return value directly, it
  // just invalidates and re-fetches GET .../payout-details, so this
  // checks the field where it actually lives.
  check('PATCH payout-details succeeds, status resets to pending_review', patchPayoutRes.status === 200 && patchPayoutRes.data.details?.verification_status === 'pending_review', JSON.stringify(patchPayoutRes.data));

  const summaryRes = await axios.get(`${API}/api/business/payouts/summary`, { headers: owner.headers });
  check('GET payouts/summary succeeds', summaryRes.status === 200 && typeof summaryRes.data.payable_cents === 'number', JSON.stringify(summaryRes.data));

  const batchesRes = await axios.get(`${API}/api/business/payouts/batches`, { headers: owner.headers });
  check('GET payouts/batches succeeds (empty array for a fresh partner)', batchesRes.status === 200 && Array.isArray(batchesRes.data), JSON.stringify(batchesRes.data));

  // ── Notification preferences ────────────────────────────────────────
  console.log('\n── Notification preferences ─────────────────────────');
  const getPrefsRes = await axios.get(`${API}/api/business/notification-preferences`, { headers: owner.headers });
  check('GET notification-preferences returns defaults (all true)', getPrefsRes.status === 200 && getPrefsRes.data.sale_paid === true, JSON.stringify(getPrefsRes.data));

  const patchPrefsRes = await axios.patch(`${API}/api/business/notification-preferences`, { gift_redeemed: false, locale: 'en', timezone: 'Europe/Amsterdam' }, { headers: owner.headers });
  check('PATCH notification-preferences succeeds', patchPrefsRes.status === 200 && patchPrefsRes.data.gift_redeemed === false && patchPrefsRes.data.locale === 'en', JSON.stringify(patchPrefsRes.data));

  // ── Location removal request (Help page) ────────────────────────────
  console.log('\n── Location removal request ─────────────────────────');
  const wrongPasswordRes = await axios
    .post(`${API}/api/business/locations/${location.id}/deletion-request`, { password: 'wrong-password', reason: 'test' }, { headers: owner.headers })
    .catch((e) => e.response);
  check('Wrong password is rejected (401 invalid_password)', wrongPasswordRes.status === 401, JSON.stringify(wrongPasswordRes.data));

  const deletionRes = await axios.post(`${API}/api/business/locations/${location.id}/deletion-request`, { password: OWNER_PASSWORD, reason: 'TASK 15 verification' }, { headers: owner.headers });
  check('Real password succeeds — removal request submitted (location-scoped, not full account closure)', deletionRes.status === 201, JSON.stringify(deletionRes.data));

  console.log('\n── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed\n`);
  console.log('  Test data created this run (not cleaned up, matching prior precedent):');
  console.log(`    partner: ${owner.partner.id}, location: ${location.id}\n`);

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌  Verification crashed:', err);
  process.exit(1);
});
