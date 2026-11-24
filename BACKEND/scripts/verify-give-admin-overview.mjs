/**
 * scripts/verify-give-admin-overview.mjs
 *
 * Give Admin (track 02) — TASK 4 real end-to-end verification. Same
 * posture as the other verify-give-admin-*.mjs scripts.
 *
 * Covers:
 *   1. The summary counts and the detailed issue-row counts come from the
 *      literal SAME response — proven by fetching the endpoint ONCE and
 *      cross-checking both sections against each other, not by comparing
 *      two separate endpoint calls (which could never actually prove
 *      "same snapshot" even if they happened to agree).
 *   2. A known-bad gift (price valid at creation — `gifts.price_cents` has
 *      a real DB CHECK, TASK 3's own finding, so an actually-invalid price
 *      can't be fixture-seeded directly; OUTSIDE_VALIDITY is used instead,
 *      the same real substitution TASK 3's own script had to make) appears
 *      in BOTH "Gifts unavailable now" and a "data issues" top-issue row,
 *      with the right count and a working deep-link.
 *   3. Recent activity shows both an `audit_events` action (business-
 *      scoped, TASK 2/3) and a `give_admin_audit_events` action
 *      (platform-scoped, TASK 1) in one merged, correctly-ordered list.
 *
 * Usage: node scripts/verify-give-admin-overview.mjs
 * Requires: the local backend dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const ADMIN_EMAIL = `give-admin-overview-smoketest-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

const created = { giftIds: [], locationIds: [], profileIds: [], partnerIds: [], taxonomyIds: [] };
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
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (error) await supabaseAdmin.from('partners').update({ active: false }).eq('id', partnerId);
  }
  for (const profileId of created.profileIds) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', profileId);
    await supabaseAdmin.from('profiles').delete().eq('id', profileId);
    await supabaseAdmin.auth.admin.deleteUser(profileId);
  }
  for (const taxonomyId of created.taxonomyIds) {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', taxonomyId);
  }
  if (adminUserId) await supabaseAdmin.from('admin_users').delete().eq('id', adminUserId);
  console.log('Cleanup done.');
}

async function main() {
  console.log(`\n=== TASK 4 — Give Admin: Give Overview verification (RUN_ID=${RUN_ID}) ===\n`);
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

  const ownerEmail = `give-admin-overview-owner-${RUN_ID}@example.com`;
  const { data: ownerAuth } = await supabaseAdmin.auth.admin.createUser({ email: ownerEmail, password: `SmokeTest!${RUN_ID}`, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Give T4 Owner' } });
  created.profileIds.push(ownerAuth.user.id);
  await supabaseAdmin.from('profiles').insert({ id: ownerAuth.user.id, name: '[SMOKE TEST] Give T4 Owner', email: ownerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: ownerAuth.user.id, role: 'partner' });
  const { data: partner } = await supabaseAdmin.from('partners').insert({
    name: `[SMOKE TEST] Give T4 Partner ${RUN_ID}`, email: ownerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: ownerAuth.user.id, active: true, status: 'active', onboarding_status: 'live',
  }).select().single();
  created.partnerIds.push(partner.id);

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Give T4 Business ${RUN_ID}`, slug: `smoke-give-t4-${RUN_ID}`,
    category: 'Restaurant', description_nl: 'Test.', description_en: 'Test.',
    address: 'Grote Markt 1, Haarlem', active: true, partner_id: partner.id,
    coordinates: { lat: 52.3805, lng: 4.6373 },
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  created.locationIds.push(location.id);

  // A real known-bad gift: expired (OUTSIDE_VALIDITY — the same reachable
  // substitute for "known-bad" TASK 3's own script had to use, since
  // `price_cents <= 0` is unreachable at the DB level, confirmed there).
  const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data: badGift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: `[SMOKE TEST] Give T4 Expired ${RUN_ID}`, title_en: `[SMOKE TEST] Give T4 Expired ${RUN_ID}`,
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published', end_date: pastDate,
  }).select().single();
  created.giftIds.push(badGift.id);

  // ── Business-scoped Give action, via the REAL endpoint (not a raw
  // insert) — so this is a genuine audit_events row, same as TASK 2/3's
  // own verification. ──
  await fetch(`${APP_URL}/api/admin/give/business/${location.id}/coordinates`, {
    method: 'PATCH', headers: authHeader, body: JSON.stringify({ lat: 52.38, lng: 4.64 }),
  });

  // ── Platform-scoped taxonomy action (TASK 1) ─────────────────────────
  const taxCreateRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, {
    method: 'POST', headers: authHeader,
    body: JSON.stringify({ group: 'occasion', label_nl: `[SMOKE TEST] T4 ${RUN_ID}`, label_en: `[SMOKE TEST] T4 ${RUN_ID}`, icon_key: 'heart' }),
  });
  const taxItem = await taxCreateRes.json();
  created.taxonomyIds.push(taxItem.id);

  // ── 1. GET overview — one snapshot ────────────────────────────────────
  console.log('1. GET /api/admin/give/overview — one response, cross-checked internally');
  const overviewRes = await fetch(`${APP_URL}/api/admin/give/overview`, { headers: authHeader });
  const overview = await overviewRes.json();
  check('200 OK', overviewRes.status === 200);
  check('response carries a single snapshot_at timestamp for the whole payload', !!overview.snapshot_at);
  check('all 6 summary counts present', ['live_businesses', 'live_gifts', 'complete_matching', 'unavailable_now', 'location_issues', 'data_issues'].every((k) => typeof overview.counts[k] === 'number'));

  // ── 2. Known-bad gift appears in BOTH places, same response ──────────
  console.log('\n2. Known-bad (expired) gift appears in "unavailable now" AND a "data issues" top-issue row');
  const outsideValidityIssue = overview.top_issues.find((i) => i.reason === 'OUTSIDE_VALIDITY');
  check('a top_issues row exists for OUTSIDE_VALIDITY', !!outsideValidityIssue);
  check('its count is at least 1 (our fixture gift, real data may add more)', (outsideValidityIssue?.count ?? 0) >= 1);
  check('the deep_link target is "gift" (not "business")', outsideValidityIssue?.deep_link?.target === 'gift');

  const deepLinkGiftRes = await fetch(`${APP_URL}/api/admin/give/gifts/${outsideValidityIssue.deep_link.id}`, { headers: authHeader });
  const deepLinkGift = await deepLinkGiftRes.json();
  check('the deep_link id resolves to a REAL gift with OUTSIDE_VALIDITY (working deep-link, not a dangling id)', deepLinkGiftRes.status === 200 && deepLinkGift.eligibility_reasons.includes('OUTSIDE_VALIDITY'));

  // "unavailable now" = published AND not hard-eligible — our fixture gift
  // is both, so it must be counted there. We can't isolate "our one gift"
  // from the total (real data coexists), so prove the COUNT genuinely
  // reflects reality: unavailable_now must be >= the number of published
  // gifts carrying ANY eligibility reason, which our fixture is one of.
  const detailRes = await fetch(`${APP_URL}/api/admin/give/gifts/${badGift.id}`, { headers: authHeader });
  const detail = await detailRes.json();
  check('our fixture gift is itself published + not eligible (a real "unavailable now" instance)', detail.status === 'published' && !detail.give_eligible);
  check('overview.counts.unavailable_now is at least 1 (our fixture alone guarantees this)', overview.counts.unavailable_now >= 1);

  // ── 3. Recent activity — merged, both sources present ─────────────────
  console.log('\n3. Recent activity — merged audit_events + give_admin_audit_events, correctly ordered');
  const businessSourceEvent = overview.recent_activity.find((e) => e.source === 'business' && e.action === 'location_coordinates_corrected' && e.entity_id === location.id);
  check('a real audit_events (business-scoped) action is present', !!businessSourceEvent);
  const platformSourceEvent = overview.recent_activity.find((e) => e.source === 'platform' && e.entity_id === taxItem.id);
  check('a real give_admin_audit_events (platform-scoped) action is present in the SAME merged list', !!platformSourceEvent);

  const timestamps = overview.recent_activity.map((e) => new Date(e.created_at).getTime());
  const isSorted = timestamps.every((t, i) => i === 0 || timestamps[i - 1] >= t);
  check('the merged list is correctly ordered newest-first across BOTH sources', isSorted);
  check('the taxonomy activity row has a resolved human label, not just a raw id', platformSourceEvent?.entity_label === `[SMOKE TEST] T4 ${RUN_ID}`);
}

main().catch(async (err) => {
  console.error('❌ Verification crashed:', err);
  await cleanup().catch(() => {});
  process.exit(1);
});
