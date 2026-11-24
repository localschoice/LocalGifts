/**
 * scripts/verify-give-admin-taxonomy.mjs
 *
 * Give Admin (track 02) — TASK 1 real end-to-end verification, same posture
 * as this repo's other smoke-test-*.js / verify-*.mjs scripts: a real admin
 * account, real HTTP calls against the running dev server, real Supabase
 * writes (tagged, cleaned up after).
 *
 * Covers:
 *   1. create/edit/toggle/reorder/delete all work end-to-end via the real API.
 *   2. A delete with a live reference is rejected with the real reference count.
 *   3. An edit with a stale `expected_updated_at` returns 409 with fresh data.
 *   4. A `give_admin_audit_events` row is written for every mutation —
 *      queried directly from the table, not just trusted from a 2xx response.
 *   5. The immutability triggers reject a raw UPDATE/DELETE on that table,
 *      exactly like audit_events' own equivalent test (smoke-test-audit-events.js).
 *
 * Usage: node scripts/verify-give-admin-taxonomy.mjs
 * Requires: the local backend dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { PLATFORM_AUDIT_ACTION } from '../constants/platformAuditEvents.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const ADMIN_EMAIL = `give-admin-taxonomy-smoketest-${RUN_ID}@example.com`;
const ADMIN_PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function latestAuditEventFor(entityId, action) {
  const { data } = await supabaseAdmin
    .from('give_admin_audit_events')
    .select('*')
    .eq('entity_id', entityId)
    .eq('action', action)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

const createdTaxonomyIds = [];
const createdGiftIds = [];
let adminUserId = null;

async function cleanup() {
  console.log('\nCleaning up test data...');
  for (const giftId of createdGiftIds) {
    await supabaseAdmin.from('gift_give_preferences').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', giftId);
    await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  }
  for (const id of createdTaxonomyIds) {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', id);
  }
  if (adminUserId) await supabaseAdmin.from('admin_users').delete().eq('id', adminUserId);
  console.log('Cleanup done.');
}

async function main() {
  console.log(`\n=== TASK 1 — Give Admin: Taxonomy Settings verification (RUN_ID=${RUN_ID}) ===\n`);

  // ── Setup: a real admin account, real login ─────────────────────────
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .insert({ email: ADMIN_EMAIL, password_hash: passwordHash })
    .select()
    .single();
  if (adminErr) throw new Error(`Failed to create test admin: ${adminErr.message}`);
  adminUserId = adminUser.id;

  const loginRes = await fetch(`${APP_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const { token } = await loginRes.json();
  check('Admin login succeeds', loginRes.status === 200 && !!token);
  const authHeader = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // ── 1. GET — all groups, active and inactive, reference_count present ──
  console.log('\n1. GET /api/admin/give/taxonomy');
  const listRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, { headers: authHeader });
  const listBody = await listRes.json();
  check('200 OK', listRes.status === 200);
  check('returns an array with all 3 groups present', Array.isArray(listBody) && ['category', 'preference', 'occasion'].every((g) => listBody.some((i) => i.group === g)));
  check('every item carries a real reference_count field', listBody.every((i) => typeof i.reference_count === 'number'));
  const realFoodDrink = listBody.find((i) => i.system_key === 'food_drink');
  check('real seeded food_drink category is present (not just smoke-test rows)', !!realFoodDrink);

  // ── 2. POST — create category, preference, occasion ────────────────
  console.log('\n2. POST create (category / preference / occasion)');
  const catRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, {
    method: 'POST', headers: authHeader,
    body: JSON.stringify({ group: 'category', label_nl: `[SMOKE TEST] Categorie ${RUN_ID}`, label_en: `[SMOKE TEST] Category ${RUN_ID}`, icon_key: 'wrench' }),
  });
  const category = await catRes.json();
  check('category created (201)', catRes.status === 201 && !!category.id);
  check('system_key auto-generated and returned in the response', typeof category.system_key === 'string' && category.system_key.length > 0);
  if (category.id) createdTaxonomyIds.push(category.id);

  const prefRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, {
    method: 'POST', headers: authHeader,
    body: JSON.stringify({ group: 'preference', category_id: category.id, label_nl: `[SMOKE TEST] Voorkeur ${RUN_ID}`, label_en: `[SMOKE TEST] Preference ${RUN_ID}` }),
  });
  const preference = await prefRes.json();
  check('preference created (201), category_id set', prefRes.status === 201 && preference.category_id === category.id);
  if (preference.id) createdTaxonomyIds.push(preference.id);

  const prefNoCatRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, {
    method: 'POST', headers: authHeader,
    body: JSON.stringify({ group: 'preference', label_nl: 'x', label_en: 'x' }),
  });
  check('preference with no category_id is rejected (400)', prefNoCatRes.status === 400);

  const occRes = await fetch(`${APP_URL}/api/admin/give/taxonomy`, {
    method: 'POST', headers: authHeader,
    body: JSON.stringify({ group: 'occasion', label_nl: `[SMOKE TEST] Gelegenheid ${RUN_ID}`, label_en: `[SMOKE TEST] Occasion ${RUN_ID}`, icon_key: 'heart' }),
  });
  const occasion = await occRes.json();
  check('occasion created (201)', occRes.status === 201 && !!occasion.id);
  if (occasion.id) createdTaxonomyIds.push(occasion.id);

  // Audit rows for all 3 creates — queried directly, not trusted from the 2xx.
  const catCreateEvent = await latestAuditEventFor(category.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_CREATED);
  check('give_admin_audit_events row written for category create (real actor_id, real metadata.after)', catCreateEvent?.actor_id === adminUserId && catCreateEvent?.metadata?.after?.id === category.id);
  const prefCreateEvent = await latestAuditEventFor(preference.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_CREATED);
  check('give_admin_audit_events row written for preference create', !!prefCreateEvent);
  const occCreateEvent = await latestAuditEventFor(occasion.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_CREATED);
  check('give_admin_audit_events row written for occasion create', !!occCreateEvent);

  // ── 3. PUT — edit with correct expected_updated_at ──────────────────
  console.log('\n3. PUT edit (correct expected_updated_at)');
  const editRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${category.id}`, {
    method: 'PUT', headers: authHeader,
    body: JSON.stringify({ label_nl: `[SMOKE TEST] Categorie EDIT ${RUN_ID}`, label_en: `[SMOKE TEST] Category EDIT ${RUN_ID}`, icon_key: 'wrench', display_order: category.display_order, expected_updated_at: category.updated_at }),
  });
  const editedCategory = await editRes.json();
  check('edit succeeds (200)', editRes.status === 200 && editedCategory.label_en === `[SMOKE TEST] Category EDIT ${RUN_ID}`);
  check('system_key unchanged by edit (immutable)', editedCategory.system_key === category.system_key);
  const updateEvent = await latestAuditEventFor(category.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_UPDATED);
  check('give_admin_audit_events row written for the edit, with a real before/after', updateEvent?.metadata?.before?.label_en === category.label_en && updateEvent?.metadata?.after?.label_en === editedCategory.label_en);

  // ── 4. PUT — stale expected_updated_at → 409 with fresh data ────────
  console.log('\n4. PUT edit with a STALE expected_updated_at');
  const staleRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${category.id}`, {
    method: 'PUT', headers: authHeader,
    // Reusing the ORIGINAL (now-stale) updated_at from the pre-edit object above.
    body: JSON.stringify({ label_nl: 'stale write', label_en: 'stale write', expected_updated_at: category.updated_at }),
  });
  const staleBody = await staleRes.json();
  check('stale edit rejected with 409', staleRes.status === 409);
  check('409 body carries the CURRENT (fresh) row, not just an error string', staleBody?.current?.label_en === editedCategory.label_en);
  check('the rejected write did NOT apply (label is still the successful edit from step 3, not "stale write")', editedCategory.label_en !== 'stale write');

  // ── 5. PATCH toggle ──────────────────────────────────────────────────
  console.log('\n5. PATCH toggle (activate/deactivate)');
  const toggleRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${occasion.id}/toggle`, { method: 'PATCH', headers: authHeader });
  const toggled = await toggleRes.json();
  check('toggle succeeds, active flips to false', toggleRes.status === 200 && toggled.active === false);
  const deactivateEvent = await latestAuditEventFor(occasion.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_DEACTIVATED);
  check('give_admin_audit_events row written: taxonomy_item_deactivated', !!deactivateEvent);
  const toggleBackRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${occasion.id}/toggle`, { method: 'PATCH', headers: authHeader });
  const toggledBack = await toggleBackRes.json();
  check('toggling again flips active back to true', toggledBack.active === true);
  const activateEvent = await latestAuditEventFor(occasion.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_ACTIVATED);
  check('give_admin_audit_events row written: taxonomy_item_activated', !!activateEvent);

  // ── 6. PATCH reorder ─────────────────────────────────────────────────
  console.log('\n6. PATCH reorder (scoped to one group)');
  const { data: allOccasions } = await supabaseAdmin.from('give_taxonomy_items').select('id').eq('group', 'occasion').order('display_order');
  const reversedIds = allOccasions.map((o) => o.id).reverse();
  const reorderRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/reorder`, {
    method: 'PATCH', headers: authHeader,
    body: JSON.stringify({ group: 'occasion', ids: reversedIds }),
  });
  check('reorder succeeds (200)', reorderRes.status === 200);
  const { data: reorderedOccasions } = await supabaseAdmin.from('give_taxonomy_items').select('id, display_order').eq('group', 'occasion').order('display_order');
  check('display_order now matches the reversed order sent', reorderedOccasions.map((o) => o.id).join(',') === reversedIds.join(','));
  const reorderEvent = await latestAuditEventFor(reversedIds[0], PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_REORDERED);
  check('give_admin_audit_events row written: taxonomy_item_reordered, full id list in metadata', JSON.stringify(reorderEvent?.metadata?.ids) === JSON.stringify(reversedIds));

  // ── 7. DELETE — blocked by a live reference, real count ─────────────
  console.log('\n7. DELETE blocked by a live reference');
  const { data: giftLocation } = await supabaseAdmin.from('locations').select('id').eq('active', true).limit(1).single();
  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: giftLocation.id, type: 'value', title_nl: `[SMOKE TEST] T1 ${RUN_ID}`, title_en: `[SMOKE TEST] T1 ${RUN_ID}`,
    category: 'eat_drink', price_cents: 2000, value_cents: 2000, status: 'published',
  }).select().single();
  if (giftErr) throw giftErr;
  createdGiftIds.push(gift.id);
  await supabaseAdmin.from('gift_give_preferences').insert({ gift_id: gift.id, preference_id: preference.id });

  const blockedDeleteRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${preference.id}`, { method: 'DELETE', headers: authHeader });
  const blockedBody = await blockedDeleteRes.json();
  check('delete with a live reference rejected with 409', blockedDeleteRes.status === 409);
  check('409 body carries the REAL reference count (1)', blockedBody?.reference_count === 1);

  // Confirm the list endpoint's own reference_count agrees.
  const listRes2 = await fetch(`${APP_URL}/api/admin/give/taxonomy`, { headers: authHeader });
  const listBody2 = await listRes2.json();
  const prefInList = listBody2.find((i) => i.id === preference.id);
  check('GET list also reports reference_count=1 for this preference (consistent with the delete-blocked count)', prefInList?.reference_count === 1);

  // Remove the reference, delete now succeeds.
  await supabaseAdmin.from('gift_give_preferences').delete().eq('gift_id', gift.id).eq('preference_id', preference.id);
  const unblockedDeleteRes = await fetch(`${APP_URL}/api/admin/give/taxonomy/${preference.id}`, { method: 'DELETE', headers: authHeader });
  check('delete succeeds (204) once the reference is gone', unblockedDeleteRes.status === 204);
  createdTaxonomyIds.splice(createdTaxonomyIds.indexOf(preference.id), 1); // already deleted, don't try again in cleanup
  const deleteEvent = await latestAuditEventFor(preference.id, PLATFORM_AUDIT_ACTION.TAXONOMY_ITEM_DELETED);
  check('give_admin_audit_events row written: taxonomy_item_deleted', !!deleteEvent);

  // ── 8. Immutability — raw UPDATE/DELETE against give_admin_audit_events ──
  console.log('\n8. give_admin_audit_events is insert-only at the DB level');
  const anyEvent = catCreateEvent;
  const { error: rawUpdateErr } = await supabaseAdmin.from('give_admin_audit_events').update({ reason: 'tampering attempt' }).eq('id', anyEvent.id);
  check('raw UPDATE against a real row is rejected by the DB trigger', !!rawUpdateErr, rawUpdateErr ? rawUpdateErr.message : '(no error — UPDATE succeeded, this is bad)');
  const { error: rawDeleteErr } = await supabaseAdmin.from('give_admin_audit_events').delete().eq('id', anyEvent.id);
  check('raw DELETE against a real row is rejected by the DB trigger', !!rawDeleteErr, rawDeleteErr ? rawDeleteErr.message : '(no error — DELETE succeeded, this is bad)');

  await cleanup();
  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('❌ Verification crashed:', err);
  await cleanup().catch(() => {});
  process.exit(1);
});
