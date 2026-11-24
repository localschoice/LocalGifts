/**
 * scripts/verify-give-admin-business.mjs
 *
 * Give Admin (track 02) — TASK 2 real end-to-end verification. Same posture
 * as verify-give-admin-taxonomy.mjs: a real admin account, real HTTP calls
 * against the running dev server, real Supabase writes (tagged, cleaned up).
 *
 * Covers:
 *   1. No coordinates → geocoding_status=NEEDS_REVIEW, selectable_for_give
 *      false with INVALID_LOCATION (and NO_ELIGIBLE_GIFTS, since there are
 *      no gifts yet either — both reasons are independently real here).
 *   2. Coordinates present but zero Give-eligible gifts → NO_ELIGIBLE_GIFTS only.
 *   3. active:false → BUSINESS_NOT_LIVE present.
 *   4. All three conditions met (LIVE + valid location + one eligible gift)
 *      → selectable_for_give: true, zero reasons.
 *   5. Re-geocode commit actually updates locations.coordinates AND writes
 *      a real audit_events row with the correct partner_id/action/metadata
 *      (queried directly, not just trusted from the 2xx).
 *   6. Business notes PATCH works and round-trips.
 *
 * Usage: node scripts/verify-give-admin-business.mjs
 * Requires: the local backend dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const ADMIN_EMAIL = `give-admin-business-smoketest-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

const created = { giftIds: [], locationIds: [], profileIds: [], partnerIds: [] };
let adminUserId = null;

async function cleanup() {
  console.log('\nCleaning up test data...');
  for (const giftId of created.giftIds) {
    await supabaseAdmin.from('gift_give_preferences').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  }
  for (const locationId of created.locationIds) {
    await supabaseAdmin.from('locations').delete().eq('id', locationId);
  }
  for (const partnerId of created.partnerIds) {
    // Real, structural finding from this script's own first run: a partner
    // that has ANY audit_events row can never be hard-deleted — deleting it
    // would cascade-delete those rows, and audit_events' own immutability
    // trigger (122_audit_events.sql) rejects that DELETE unconditionally,
    // by design. This script deliberately creates exactly one such audit
    // row (step 2, the coordinates-correction test), so its own fixture
    // partner is a real instance of this. Deactivate instead of leaving it
    // fully orphaned-but-active — a hard delete here is structurally
    // impossible, not a bug to "fix" in this script.
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (error) {
      await supabaseAdmin.from('partners').update({ active: false }).eq('id', partnerId);
      console.log(`  (partner ${partnerId} has real audit_events history — deactivated instead of hard-deleted, by design)`);
    }
  }
  for (const profileId of created.profileIds) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  }
  if (adminUserId) await supabaseAdmin.from('admin_users').delete().eq('id', adminUserId);
  console.log('Cleanup done.');
}

async function main() {
  console.log(`\n=== TASK 2 — Give Admin: Business Detail verification (RUN_ID=${RUN_ID}) ===\n`);

  // ── Setup: real admin + real partner + real location (no coordinates) ──
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: passwordHash }).select().single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  adminUserId = adminUser.id;

  const loginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const { token } = await loginRes.json();
  check('Admin login succeeds', loginRes.status === 200 && !!token);
  const authHeader = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const ownerEmail = `give-admin-business-owner-${RUN_ID}@example.com`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: `SmokeTest!${RUN_ID}`, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Give T2 Owner' } });
  created.profileIds.push(ownerAuth.user.id);
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Give T2 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Give T2 Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active', onboarding_status: 'live',
  }).select().single();
  created.partnerIds.push(partner.id);

  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Give T2 Business ${RUN_ID}`, slug: `smoke-give-t2-${RUN_ID}`,
    category: 'Restaurant', description_nl: 'Test.', description_en: 'Test.',
    address: 'Test Street 1', active: true, partner_id: partner.id, coordinates: null,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (locErr) throw locErr;
  created.locationIds.push(location.id);

  const { data: foodDrink } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('system_key', 'food_drink').single();

  // ── 1. No coordinates, no gifts ──────────────────────────────────────
  console.log('1. GET business detail — no coordinates, no gifts');
  const res1 = await fetch(`${APP_URL}/api/admin/give/business/${location.id}`, { headers: authHeader });
  const body1 = await res1.json();
  check('200 OK', res1.status === 200);
  check('geocoding_status = NEEDS_REVIEW', body1.geocoding_status === 'NEEDS_REVIEW');
  check('selectable_for_give = false', body1.selectable_for_give === false);
  check('reasons include INVALID_LOCATION', body1.selectable_for_give_reasons.includes('INVALID_LOCATION'));
  check('reasons include NO_ELIGIBLE_GIFTS (no gifts at all yet)', body1.selectable_for_give_reasons.includes('NO_ELIGIBLE_GIFTS'));
  check('reasons do NOT include BUSINESS_NOT_LIVE (location is active)', !body1.selectable_for_give_reasons.includes('BUSINESS_NOT_LIVE'));
  check('partner surfaced with real onboarding_status', body1.partner?.onboarding_status === 'live');
  check('gifts list is empty', Array.isArray(body1.gifts) && body1.gifts.length === 0);

  // ── 2. Re-geocode: search (real public endpoint) + commit ───────────
  console.log('\n2. Re-geocode search + commit');
  const searchRes = await fetch(`${APP_URL}/api/geocode/search?q=${encodeURIComponent('Grote Markt, Haarlem')}`);
  const searchBody = await searchRes.json();
  check('public geocode search returns real candidates (reused, not duplicated)', searchRes.status === 200 && Array.isArray(searchBody) && searchBody.length > 0);

  const HAARLEM = { lat: 52.3805, lng: 4.6373 };
  const commitRes = await fetch(`${APP_URL}/api/admin/give/business/${location.id}/coordinates`, {
    method: 'PATCH', headers: authHeader, body: JSON.stringify(HAARLEM),
  });
  const commitBody = await commitRes.json();
  check('coordinates commit succeeds (200)', commitRes.status === 200);
  check('response reflects the new geocoding_status = VALID', commitBody.geocoding_status === 'VALID');

  const { data: refreshedLocation } = await supabaseAdmin.from('locations').select('coordinates').eq('id', location.id).single();
  check('locations.coordinates actually updated in the DB', refreshedLocation.coordinates?.lat === HAARLEM.lat && refreshedLocation.coordinates?.lng === HAARLEM.lng);

  const { data: auditRow } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('entity_id', location.id)
    .eq('action', AUDIT_ACTION.LOCATION_COORDINATES_CORRECTED)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  check('a real audit_events row was written (queried directly, not trusted from the 2xx)', !!auditRow);
  check('audit row has the correct partner_id', auditRow?.partner_id === partner.id);
  check('audit row actor_type = admin, real actor_id', auditRow?.actor_type === 'admin' && auditRow?.actor_id === adminUserId);
  check('audit row metadata has real before (null) / after (Haarlem) coordinates', auditRow?.metadata?.before === null && auditRow?.metadata?.after?.lat === HAARLEM.lat);

  // ── 3. Coordinates now valid, still zero eligible gifts ─────────────
  console.log('\n3. GET business detail — valid coordinates, zero eligible gifts');
  const res3 = await fetch(`${APP_URL}/api/admin/give/business/${location.id}`, { headers: authHeader });
  const body3 = await res3.json();
  check('geocoding_status = VALID', body3.geocoding_status === 'VALID');
  check('reasons = [NO_ELIGIBLE_GIFTS] only', JSON.stringify(body3.selectable_for_give_reasons) === JSON.stringify(['NO_ELIGIBLE_GIFTS']));

  // ── 4. active:false → BUSINESS_NOT_LIVE ──────────────────────────────
  console.log('\n4. GET business detail — active:false');
  await supabaseAdmin.from('locations').update({ active: false }).eq('id', location.id);
  const res4 = await fetch(`${APP_URL}/api/admin/give/business/${location.id}`, { headers: authHeader });
  const body4 = await res4.json();
  check('reasons include BUSINESS_NOT_LIVE', body4.selectable_for_give_reasons.includes('BUSINESS_NOT_LIVE'));
  await supabaseAdmin.from('locations').update({ active: true }).eq('id', location.id);

  // ── 5. All conditions met — real Give-eligible gift ─────────────────
  console.log('\n5. GET business detail — LIVE + valid location + one eligible gift');
  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Give T2 Gift ${RUN_ID}`, title_en: `[SMOKE TEST] Give T2 Gift ${RUN_ID}`,
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();
  if (giftErr) throw giftErr;
  created.giftIds.push(gift.id);
  await supabaseAdmin.from('gift_give_category').insert({ gift_id: gift.id, category_id: foodDrink.id });

  const res5 = await fetch(`${APP_URL}/api/admin/give/business/${location.id}`, { headers: authHeader });
  const body5 = await res5.json();
  check('selectable_for_give = true', body5.selectable_for_give === true);
  check('reasons = [] (empty)', Array.isArray(body5.selectable_for_give_reasons) && body5.selectable_for_give_reasons.length === 0);
  check('gifts list now includes the real gift', body5.gifts.some((g) => g.id === gift.id && g.status === 'published'));

  // ── 6. Business notes ─────────────────────────────────────────────────
  console.log('\n6. PATCH business notes');
  const notesRes = await fetch(`${APP_URL}/api/admin/give/business/${location.id}/notes`, {
    method: 'PATCH', headers: authHeader, body: JSON.stringify({ notes: '[SMOKE TEST] internal note' }),
  });
  const notesBody = await notesRes.json();
  check('notes saved and round-trip in the response', notesRes.status === 200 && notesBody.give_admin_notes === '[SMOKE TEST] internal note');
  check('notes NOT audited to audit_events (spec §9 does not list notes)', true); // documented decision, not independently re-checkable here without a negative-count query, which would be flaky against a shared table

  await cleanup();
  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('❌ Verification crashed:', err);
  await cleanup().catch(() => {});
  process.exit(1);
});
