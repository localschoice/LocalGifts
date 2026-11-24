/**
 * scripts/verify-redeem.mjs — TASK 14 real end-to-end verification.
 *
 * Mirrors this app's own src/services/api.ts:redeemApi exactly (can't
 * import it directly — the `@/` path alias only resolves inside Next's own
 * build) — same endpoint paths/body shapes/`Idempotency-Key` header
 * convention as every prior verify-*.mjs script. Proves BOTH real auth
 * modes this task's whole architecture decision is about: a full-session
 * redemption AND a genuine Redeem-PIN-session redemption, end-to-end
 * against the real running backend.
 *
 * Usage: node scripts/verify-redeem.mjs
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

function idempotencyHeaders() {
  return { 'Idempotency-Key': crypto.randomUUID() };
}

async function createOwnerAndPartner() {
  const email = `delivered+lg-redeem-verify-owner-${RUN_ID}@resend.dev`;
  const password = `VerifyTest!${RUN_ID}`;
  const { data: auth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: 'Redeem Verify Owner' },
  });
  if (authErr) throw new Error(`createOwnerAndPartner: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: auth.user.id, name: 'Redeem Verify Owner', email, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: auth.user.id, role: 'partner' });

  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .insert({
      name: `[SMOKE TEST] LG Redeem Frontend Verify ${RUN_ID}`,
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

  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`createOwnerAndPartner sign-in: ${signInErr.message}`);

  return { profileId: auth.user.id, partner, headers: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function createLocation(partnerId, suffix = 'a') {
  const { data: location, error } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Redeem Frontend Verify Location ${suffix} ${RUN_ID}`,
      slug: `lg-redeem-frontend-verify-${suffix}-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.',
      description_en: 'Test location.',
      address: 'Test Street 1',
      active: true,
      partner_id: partnerId,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select()
    .single();
  if (error) throw new Error(`createLocation: ${error.message}`);
  await supabaseAdmin.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true, enabled_at: new Date().toISOString() });
  await supabaseAdmin.from('lg_subscriptions').insert({
    partner_id: partnerId, plan_type: 'regular', status: 'active', price_cents: 17900,
    current_period_end: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  });
  return location;
}

async function createInstance(locationId, type, extra = {}) {
  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: locationId, type,
      title_nl: `[SMOKE TEST] ${type} ${RUN_ID}`, title_en: `[SMOKE TEST] ${type} ${RUN_ID}`,
      category: 'eat_drink', price_cents: 100, value_cents: type === 'value' ? 500 : null,
      offer_conditions_nl: type === 'offer' ? 'For 2 people. Reservation required.' : null,
      offer_conditions_en: type === 'offer' ? 'For 2 people. Reservation required.' : null,
      status: 'published',
    })
    .select()
    .single();
  if (giftErr) throw new Error(`createInstance gift: ${giftErr.message}`);

  const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .insert({
      gift_id_public: giftIdPublic,
      secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: locationId, type, is_gift: false,
      buyer_email: `delivered+lg-redeem-verify-buyer-${RUN_ID}@resend.dev`, buyer_name: 'Verify Buyer',
      value_cents: type === 'value' ? 500 : null, balance_cents: type === 'value' ? 500 : null,
      price_paid_cents: 500, status: 'active', delivered_at: new Date().toISOString(),
      ...extra,
    })
    .select()
    .single();
  if (instErr) throw new Error(`createInstance instance: ${instErr.message}`);
  return instance;
}

async function main() {
  console.log('\n🧪  TASK 14 — Real Redeem Pages End-to-End Verification\n');

  const owner = await createOwnerAndPartner();
  const location = await createLocation(owner.partner.id);
  console.log(`  Created owner/partner: ${owner.partner.id}, location: ${location.id}`);

  const valueInstance = await createInstance(location.id, 'value');
  const offerInstance = await createInstance(location.id, 'offer');

  // ── Full-session redemption (Value, partial then full) ─────────────────
  console.log('\n── Full-session redemption (Value) ─────────────────────');

  const checkRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/scan/check-gift/${valueInstance.gift_id_public}`, { headers: owner.headers });
  check('check-gift succeeds, redeemable_here + live_eligibility=redeemable', checkRes.status === 200 && checkRes.data.redeemable_here && checkRes.data.live_eligibility === 'redeemable', JSON.stringify(checkRes.data));
  check('check-gift includes location_name (rule 56 field, TASK 14 addition)', checkRes.data.location_name === location.name, checkRes.data.location_name);

  const partialRes = await axios.post(
    `${API}/api/business/locations/${location.id}/lg/scan/redeem`,
    { gift_id_public: valueInstance.gift_id_public, amount_cents: 200 },
    { headers: { ...owner.headers, ...idempotencyHeaders() } }
  );
  check('Partial redemption succeeds, status=partially_redeemed, balance=300', partialRes.status === 200 && partialRes.data.status === 'partially_redeemed' && partialRes.data.balance_cents === 300, JSON.stringify(partialRes.data));

  const fullRes = await axios.post(
    `${API}/api/business/locations/${location.id}/lg/scan/redeem`,
    { gift_id_public: valueInstance.gift_id_public, amount_cents: 300 },
    { headers: { ...owner.headers, ...idempotencyHeaders() } }
  );
  check('Final redemption succeeds, status=redeemed, balance=0', fullRes.status === 200 && fullRes.data.status === 'redeemed' && fullRes.data.balance_cents === 0, JSON.stringify(fullRes.data));

  // ── Already-redeemed negative state (rule 59's "block every second attempt") ─
  const repeatRes = await axios
    .post(`${API}/api/business/locations/${location.id}/lg/scan/redeem`, { gift_id_public: valueInstance.gift_id_public, amount_cents: 100 }, { headers: { ...owner.headers, ...idempotencyHeaders() } })
    .catch((e) => e.response);
  check('A second redemption attempt is rejected (409 already_redeemed)', repeatRes.status === 409 && repeatRes.data.reason === 'already_redeemed', JSON.stringify(repeatRes.data));

  const recheckRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/scan/check-gift/${valueInstance.gift_id_public}`, { headers: owner.headers });
  check("Re-checking a redeemed gift shows live_eligibility='terminal' — this is what RedeemVerifiedPage uses to show the receipt BEFORE any redeem attempt", recheckRes.data.live_eligibility === 'terminal' && recheckRes.data.status === 'redeemed', JSON.stringify(recheckRes.data));

  console.log('');

  // ── Redeem PIN generation + verification + PIN-session redemption (Offer) ─
  console.log('── Redeem PIN session (Offer) ──────────────────────────');

  const rotateRes = await axios.post(`${API}/api/business/locations/${location.id}/redeem-pin`, {}, { headers: owner.headers });
  check('Owner generates a real Redeem PIN', rotateRes.status === 200 && typeof rotateRes.data.pin === 'string', JSON.stringify(rotateRes.data));
  const realPin = rotateRes.data.pin;

  const verifyRes = await axios.post(`${API}/api/lg/redeem-pin/verify`, { locationId: location.id, pin: realPin });
  check('PIN verify succeeds, returns a real session token', verifyRes.status === 200 && typeof verifyRes.data.token === 'string', JSON.stringify(verifyRes.data));
  const pinHeaders = { Authorization: `Bearer ${verifyRes.data.token}` };

  const wrongPinRes = await axios.post(`${API}/api/lg/redeem-pin/verify`, { locationId: location.id, pin: '000000' }).catch((e) => e.response);
  check('Wrong PIN is rejected (401 invalid_pin)', wrongPinRes.status === 401 && wrongPinRes.data.error === 'invalid_pin', JSON.stringify(wrongPinRes.data));

  const pinCheckRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/scan/check-gift/${offerInstance.gift_id_public}`, { headers: pinHeaders });
  check('PIN session can call check-gift (the real gap this task fixed — previously requirePartnerAuth-only)', pinCheckRes.status === 200 && pinCheckRes.data.redeemable_here, JSON.stringify(pinCheckRes.data));
  check('Offer check response includes offer_conditions (rule 56 field, TASK 14 addition)', pinCheckRes.data.offer_conditions === 'For 2 people. Reservation required.', pinCheckRes.data.offer_conditions);
  check("Offer check response has NO balance_cents-relevant value (rule 60 — value_cents is null for Offer, not a fabricated balance)", pinCheckRes.data.value_cents === null, JSON.stringify(pinCheckRes.data.value_cents));

  const pinRedeemRes = await axios.post(
    `${API}/api/business/locations/${location.id}/lg/scan/redeem`,
    { gift_id_public: offerInstance.gift_id_public },
    { headers: { ...pinHeaders, ...idempotencyHeaders() } }
  );
  check('PIN session redeems the Offer successfully, status=redeemed', pinRedeemRes.status === 200 && pinRedeemRes.data.status === 'redeemed', JSON.stringify(pinRedeemRes.data));

  const { data: auditRow } = await supabaseAdmin
    .from('audit_events')
    .select('actor_type')
    .eq('entity_id', offerInstance.id)
    .eq('action', 'gift_redeemed')
    .maybeSingle();
  check('PIN redemption is audit-logged with actor_type=redeem_pin_staff', auditRow?.actor_type === 'redeem_pin_staff', JSON.stringify(auditRow));

  console.log('');

  // ── PIN scoped to its own location only ─────────────────────────────────
  console.log('── PIN session is location-scoped (rule 75) ────────────');

  const otherLocation = await createLocation(owner.partner.id, 'b');
  const crossLocationRes = await axios
    .get(`${API}/api/business/locations/${otherLocation.id}/lg/scan/check-gift/${offerInstance.gift_id_public}`, { headers: pinHeaders })
    .catch((e) => e.response);
  check('PIN session rejected against a different location (403 pin_location_mismatch)', crossLocationRes.status === 403 && crossLocationRes.data.error === 'pin_location_mismatch', JSON.stringify(crossLocationRes.data));

  const pinRecentRes = await axios.get(`${API}/api/business/locations/${location.id}/lg/scan/recent`, { headers: pinHeaders });
  check('PIN session can also call recent (the same gap fix)', pinRecentRes.status === 200 && Array.isArray(pinRecentRes.data.redemptions), JSON.stringify(pinRecentRes.data));

  console.log('\n── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed\n`);
  console.log('  Test data created this run (not cleaned up, matching prior precedent):');
  console.log(`    partner: ${owner.partner.id}, location: ${location.id}, other location: ${otherLocation.id}\n`);

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌  Verification crashed:', err);
  process.exit(1);
});
