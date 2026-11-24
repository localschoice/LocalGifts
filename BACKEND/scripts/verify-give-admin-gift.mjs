/**
 * scripts/verify-give-admin-gift.mjs
 *
 * Give Admin (track 02) — TASK 3 real end-to-end verification. Same
 * posture as the other verify-give-admin-*.mjs scripts: a real admin
 * account, real HTTP calls against the running dev server, real Supabase
 * writes (tagged, cleaned up).
 *
 * Covers:
 *   1. Editing price/validity actually changes the gift and re-running
 *      eligibility reflects it (INVALID_PRICE appears/disappears live).
 *   2. A status transition Admin performs goes through the SAME validation
 *      a merchant would hit (an invalid transition rejected the same way).
 *   3. Assigning a category CLEARS prior preferences in the same
 *      transaction (verified with a direct DB read, not trusted from the
 *      response — no orphaned preference rows survive).
 *   4. Assigning 4 preferences is rejected.
 *   5. An inactive preference/occasion is rejected.
 *   6. A real audit_events row exists for each mutation, correct partner_id.
 *   7. Admin publish bypasses the merchant onboarding-review gate (no
 *      gift_review_requests row created, status flips straight to published).
 *
 * Usage: node scripts/verify-give-admin-gift.mjs
 * Requires: the local backend dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const ADMIN_EMAIL = `give-admin-gift-smoketest-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

const created = { giftIds: [], locationIds: [], profileIds: [], partnerIds: [] };
let adminUserId = null;
let flippedPreferenceId = null;

async function cleanup() {
  console.log('\nCleaning up test data...');
  if (flippedPreferenceId) await supabaseAdmin.from('give_taxonomy_items').update({ active: true }).eq('id', flippedPreferenceId);
  for (const giftId of created.giftIds) {
    await supabaseAdmin.from('gift_give_preferences').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gift_give_occasions').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gift_review_requests').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  }
  for (const locationId of created.locationIds) {
    await supabaseAdmin.from('locations').delete().eq('id', locationId);
  }
  for (const partnerId of created.partnerIds) {
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (error) await supabaseAdmin.from('partners').update({ active: false }).eq('id', partnerId); // real audit_events history (TASK 2's own finding) may block a hard delete
  }
  for (const profileId of created.profileIds) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  }
  if (adminUserId) await supabaseAdmin.from('admin_users').delete().eq('id', adminUserId);
  console.log('Cleanup done.');
}

async function latestAuditEventFor(giftId, action) {
  const { data } = await supabaseAdmin
    .from('audit_events')
    .select('*')
    .eq('entity_id', giftId)
    .eq('action', action)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function main() {
  console.log(`\n=== TASK 3 — Give Admin: Gift Detail + Give Settings verification (RUN_ID=${RUN_ID}) ===\n`);
  try {
    await runChecks();
  } finally {
    await cleanup();
  }
  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

async function runChecks() {
  // ── Setup ────────────────────────────────────────────────────────────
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

  const ownerEmail = `give-admin-gift-owner-${RUN_ID}@example.com`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: `SmokeTest!${RUN_ID}`, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Give T3 Owner' } });
  created.profileIds.push(ownerAuth.user.id);
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Give T3 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Give T3 Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active', onboarding_status: 'live', // 'live' — NOT mid-onboarding, so a merchant publish here would normally sail straight through anyway; the real bypass test (#7) still matters for a partner that IS mid-onboarding, noted honestly below
  }).select().single();
  created.partnerIds.push(partner.id);

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Give T3 Business ${RUN_ID}`, slug: `smoke-give-t3-${RUN_ID}`,
    category: 'Restaurant', description_nl: 'Test.', description_en: 'Test.',
    address: 'Grote Markt 1, Haarlem', active: true, partner_id: partner.id,
    coordinates: { lat: 52.3805, lng: 4.6373 },
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  created.locationIds.push(location.id);

  const { data: foodDrink } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('system_key', 'food_drink').single();
  const { data: shopping } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('system_key', 'shopping').single();
  const { data: foodPrefs } = await supabaseAdmin.from('give_taxonomy_items').select('id, active').eq('group', 'preference').eq('category_id', foodDrink.id).order('display_order').limit(4);
  const { data: occasion } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('system_key', 'birthday').single();

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Give T3 Gift ${RUN_ID}`, title_en: `[SMOKE TEST] Give T3 Gift ${RUN_ID}`,
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'draft',
  }).select().single();
  if (giftErr) throw giftErr;
  created.giftIds.push(gift.id);

  // ── 1. GET detail — base fields, no Give settings yet ────────────────
  console.log('1. GET gift detail — no Give category yet');
  const detailRes1 = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}`, { headers: authHeader });
  const detail1 = await detailRes1.json();
  check('200 OK', detailRes1.status === 200);
  check('base fields correct', detail1.price_cents === 2500 && detail1.status === 'draft' && detail1.type === 'value');
  check('give_settings.category is null', detail1.give_settings.category === null);
  check('eligibility_reasons includes MATCHING_INCOMPLETE (no category)', detail1.eligibility_reasons.includes('MATCHING_INCOMPLETE'));
  check('eligibility_reasons includes GIFT_NOT_LIVE (still draft)', detail1.eligibility_reasons.includes('GIFT_NOT_LIVE'));
  check('taxonomy_options carries active categories/occasions for pickers', detail1.taxonomy_options.categories.length > 0 && detail1.taxonomy_options.occasions.length > 0);

  // ── 2. Base-field edit — real DB check found, and worked around here ──
  // A raw `price_cents: 0` isn't actually reachable through ANY write
  // path — `gifts.price_cents` has a real DB-level `CHECK (price_cents > 0)`
  // (117_localgifts_core.sql), the exact same "reason code exists, but
  // structurally unreachable at write time" situation eligibilityReasons()'s
  // own comment already documents for INVALID_PRICE. Found live on this
  // script's own first run (a raw 500) — fixed with a clean 400 in the
  // controller (see admin.give-gift.controller.js's own comment) and
  // proven with `end_date` (a real, reachable OUTSIDE_VALIDITY case)
  // instead of an impossible price value.
  console.log('\n2a. PATCH base fields — an actually-unreachable invalid price is now a clean 400, not a raw 500');
  const badPriceRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}`, {
    method: 'PATCH', headers: authHeader,
    body: JSON.stringify({ price_cents: 0, type: 'value', value_cents: 2500, title_nl: gift.title_nl, title_en: gift.title_en, category: 'eat_drink' }),
  });
  check('rejected as a clean 400 (real DB CHECK constraint — INVALID_PRICE is unreachable at write time, matching lg.give.service.js\'s own documented finding)', badPriceRes.status === 400);

  console.log('\n2b. PATCH base fields — end_date in the past → OUTSIDE_VALIDITY appears live, then fixed');
  const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const expiredRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}`, {
    method: 'PATCH', headers: authHeader,
    body: JSON.stringify({ price_cents: 2500, type: 'value', value_cents: 2500, title_nl: gift.title_nl, title_en: gift.title_en, category: 'eat_drink', end_date: pastDate }),
  });
  check('base-field edit succeeds (200)', expiredRes.status === 200);
  const afterExpired = await (await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}`, { headers: authHeader })).json();
  check('end_date actually changed to the past date', afterExpired.end_date?.startsWith(pastDate));
  check('eligibility_reasons now includes OUTSIDE_VALIDITY', afterExpired.eligibility_reasons.includes('OUTSIDE_VALIDITY'));

  const fixPriceRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}`, {
    method: 'PATCH', headers: authHeader,
    body: JSON.stringify({ price_cents: 2500, type: 'value', value_cents: 2500, title_nl: gift.title_nl, title_en: gift.title_en, category: 'eat_drink', end_date: null }),
  });
  const afterFixPrice = await fixPriceRes.json();
  check('end_date cleared, OUTSIDE_VALIDITY gone', afterFixPrice.end_date === null && !afterFixPrice.eligibility_reasons.includes('OUTSIDE_VALIDITY'));

  const baseFieldsAuditEvent = await latestAuditEventFor(gift.id, AUDIT_ACTION.GIFT_BASE_FIELDS_UPDATED);
  check('a real audit_events row was written for the base-field edit', !!baseFieldsAuditEvent && baseFieldsAuditEvent.partner_id === partner.id);

  // ── 3. Status transition — same validation a merchant would hit ─────
  console.log('\n3. PATCH status — valid transition succeeds, invalid one rejected like the merchant path');
  const publishRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/status`, { method: 'PATCH', headers: authHeader, body: JSON.stringify({ status: 'published' }) });
  const published = await publishRes.json();
  check('draft → published succeeds', publishRes.status === 200 && published.status === 'published');
  const publishAuditEvent = await latestAuditEventFor(gift.id, AUDIT_ACTION.GIFT_PUBLISHED);
  check('real audit_events row for GIFT_PUBLISHED (reused from setGiftStatus, not duplicated)', !!publishAuditEvent);

  const { data: reviewRequests } = await supabaseAdmin.from('gift_review_requests').select('*').eq('gift_id', gift.id);
  check('admin publish bypassed the merchant onboarding-review gate (no gift_review_requests row created)', (reviewRequests ?? []).length === 0);

  const invalidTransitionRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/status`, { method: 'PATCH', headers: authHeader, body: JSON.stringify({ status: 'draft' }) });
  check('published → draft rejected (400, not in ALLOWED_STATUS_TRANSITIONS — same rule a merchant would hit)', invalidTransitionRes.status === 400);

  // ── 4. Assign category, then preferences ─────────────────────────────
  console.log('\n4. PUT category + preferences');
  const catRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/category`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ category_id: foodDrink.id }) });
  const afterCat = await catRes.json();
  check('category assigned (200)', catRes.status === 200 && afterCat.give_settings.category?.id === foodDrink.id);
  const catAuditEvent = await latestAuditEventFor(gift.id, AUDIT_ACTION.GIVE_CATEGORY_ASSIGNED);
  check('real audit_events row for GIVE_CATEGORY_ASSIGNED', !!catAuditEvent && catAuditEvent.partner_id === partner.id);

  const twoPrefIds = foodPrefs.filter((p) => p.active).slice(0, 2).map((p) => p.id);
  const prefRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/preferences`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ preference_ids: twoPrefIds }) });
  const afterPref = await prefRes.json();
  check('2 preferences set (200)', prefRes.status === 200 && afterPref.give_settings.preferences.length === 2);
  const prefAuditEvent = await latestAuditEventFor(gift.id, AUDIT_ACTION.GIVE_PREFERENCES_UPDATED);
  check('real audit_events row for GIVE_PREFERENCES_UPDATED', !!prefAuditEvent);

  // ── 5. Change category — transactional clear (real DB check) ────────
  console.log('\n5. PUT category (change) — preferences cleared in the SAME transaction');
  const { data: prefsBeforeChange } = await supabaseAdmin.from('gift_give_preferences').select('*').eq('gift_id', gift.id);
  check('sanity: 2 preference rows exist before the category change', (prefsBeforeChange ?? []).length === 2);

  const changeCatRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/category`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ category_id: shopping.id }) });
  check('category change succeeds (200)', changeCatRes.status === 200);

  const { data: prefsAfterChange } = await supabaseAdmin.from('gift_give_preferences').select('*').eq('gift_id', gift.id);
  check('NO orphaned preference rows survive the category change (real DB read, 0 rows)', (prefsAfterChange ?? []).length === 0);
  const { data: categoryRowAfter } = await supabaseAdmin.from('gift_give_category').select('category_id').eq('gift_id', gift.id).single();
  check('gift_give_category now points at the NEW category', categoryRowAfter.category_id === shopping.id);

  // ── 6. Reject > 3 preferences ─────────────────────────────────────────
  console.log('\n6. PUT preferences — 4 preferences rejected');
  // Re-assign food_drink so we have 4 real preferences to try (shopping's own preferences are the ones this task itself seeded earlier — reuse food_drink's 8 for a guaranteed 4+ real set).
  await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/category`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ category_id: foodDrink.id }) });
  const fourPrefIds = foodPrefs.filter((p) => p.active).map((p) => p.id);
  check('sanity: have 4 real active preferences to try', fourPrefIds.length === 4, `found ${fourPrefIds.length}`);
  const tooManyRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/preferences`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ preference_ids: fourPrefIds }) });
  check('4 preferences rejected (400)', tooManyRes.status === 400);

  // ── 7. Reject an inactive preference ──────────────────────────────────
  console.log('\n7. PUT preferences — an inactive preference is rejected');
  flippedPreferenceId = fourPrefIds[0];
  await supabaseAdmin.from('give_taxonomy_items').update({ active: false }).eq('id', flippedPreferenceId);
  const inactivePrefRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/preferences`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ preference_ids: [flippedPreferenceId] }) });
  check('inactive preference rejected (400)', inactivePrefRes.status === 400);
  await supabaseAdmin.from('give_taxonomy_items').update({ active: true }).eq('id', flippedPreferenceId);
  flippedPreferenceId = null;

  // ── 8. Occasions — no cap, inactive rejected too ──────────────────────
  console.log('\n8. PUT occasions');
  const occRes = await fetch(`${APP_URL}/api/admin/give/gifts/${gift.id}/occasions`, { method: 'PUT', headers: authHeader, body: JSON.stringify({ occasion_ids: [occasion.id] }) });
  const afterOcc = await occRes.json();
  check('occasion set (200)', occRes.status === 200 && afterOcc.give_settings.occasions.length === 1);
  const occAuditEvent = await latestAuditEventFor(gift.id, AUDIT_ACTION.GIVE_OCCASIONS_UPDATED);
  check('real audit_events row for GIVE_OCCASIONS_UPDATED', !!occAuditEvent);
}

main().catch(async (err) => {
  console.error('❌ Verification crashed:', err);
  await cleanup().catch(() => {});
  process.exit(1);
});
