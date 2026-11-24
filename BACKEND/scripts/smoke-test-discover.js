/**
 * scripts/smoke-test-discover.js
 *
 * TASK 21 — Discover Backend Extension: live regression test for
 * GET /api/lg/gifts, the new GET /api/lg/places, and GET /api/lg/reference-location.
 *
 * Builds a deliberately hand-crafted dataset (not 1-2 rows) so every real
 * tie-break tier in §20.2's sort contract is actually exercised, not just
 * "it returned something in some order."
 *
 * Usage: node scripts/smoke-test-discover.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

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

async function get(path) {
  const res = await fetch(`${APP_URL}${path}`);
  return { status: res.status, body: await res.json() };
}

function insertLocation({ name: shortName, ...overrides } = {}) {
  return supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Discover QA ${shortName ?? ''} ${RUN_ID}`,
    slug: `smoke-test-discover-qa-${(shortName ?? 'x').toLowerCase()}-${RUN_ID}`,
    category: 'Bar & Café',
    description_nl: 'Testlocatie.', description_en: 'Test location.',
    address: 'Test Street 1', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'),
    ...overrides,
  }).select().single();
}

// RUN_TAG is embedded in every test gift's title and used to scope the
// broad list queries below via `search=` — this DB has ~100+ published
// gifts accumulated from prior tasks' own smoke tests (all real, not
// cleaned up per this project's convention), so an unscoped query would mix
// this run's carefully hand-crafted tie-break cases with unrelated old
// data and could push a low-ranked row (e.g. the deliberately-unrated G3)
// past the API's own 50-row page cap. Scoping by search is the realistic
// fix — not raising the cap, which is a real, correct limit.
const RUN_TAG = String(RUN_ID); // also naturally present in every test location's name (see insertLocation) — one scoping term covers both Gifts and Places search

// `label` becomes part of both titles, always prefixed with RUN_TAG so
// every test gift is findable via `search=RUN_TAG` regardless of what else
// it's meant to test. The dedicated search-relevance-tiering gifts (G7/G8/
// G9prefix) pass their own literal `title_en` override instead (see below)
// since THEY need an exact "Sunset Dinner"-family title, not the RUN_TAG scoping.
function insertGift(locationId, { label, ...overrides } = {}) {
  const title = label ? `[SMOKE TEST] ${RUN_TAG} ${label}` : `[SMOKE TEST] ${RUN_TAG} Gift`;
  return supabaseAdmin.from('gifts').insert({
    location_id: locationId, type: 'value', category: 'eat_drink',
    title_nl: title, title_en: title,
    price_cents: 1000, value_cents: 1000, validity_days: 365, status: 'published',
    ...overrides,
  }).select().single();
}

function insertInstance(giftId, locationId, status) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: giftId, location_id: locationId, type: 'value',
    buyer_email: `delivered+lg-discover-qa-${RUN_ID}@resend.dev`,
    value_cents: 1000, balance_cents: 1000, price_paid_cents: 1000,
    status, delivered_at: new Date().toISOString(),
  }).select().single();
}

async function insertSubmittedReview(giftInstanceId, locationId, overallRating) {
  const { error } = await supabaseAdmin.from('gift_reviews').insert({
    gift_instance_id: giftInstanceId, location_id: locationId,
    overall_rating: overallRating, would_recommend: true,
    review_token: crypto.randomBytes(12).toString('hex'),
    invite_sent_at: new Date().toISOString(), submitted_at: new Date().toISOString(),
  });
  if (error) throw new Error(`insertSubmittedReview: ${error.message}`);
}

async function addReviews(giftId, locationId, ratings) {
  for (const rating of ratings) {
    const { data: instance } = await insertInstance(giftId, locationId, 'redeemed');
    await insertSubmittedReview(instance.id, locationId, rating);
  }
}

async function main() {
  console.log('');
  console.log('🧪  TASK 21 — Discover Backend Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  console.log('── Setup ─────────────────────────────────────────────');
  // L1: near Haarlem (Amsterdam, ~20km), active, many gifts/reviews.
  const { data: L1 } = await insertLocation({ name: 'Near', coordinates: { lat: 52.3676, lng: 4.9041 } });
  // L2: far from Haarlem (Groningen, ~180km), active, one rated gift.
  const { data: L2 } = await insertLocation({ name: 'Far', coordinates: { lat: 53.2194, lng: 6.5665 } });
  // L3: inactive — Part A fix target.
  const { data: L3 } = await insertLocation({ name: 'Inactive', active: false, coordinates: { lat: 52.3676, lng: 4.9041 } });
  // L4: no coordinates at all — distance-filter edge case.
  const { data: L4 } = await insertLocation({ name: 'NoCoords', coordinates: null });
  // L5/L6: both unrated (tie through the rating tiers), different eligible_gift_count.
  const { data: L5 } = await insertLocation({ name: 'ManyGifts', coordinates: { lat: 52.3676, lng: 4.9041 } });
  const { data: L6 } = await insertLocation({ name: 'FewGifts', coordinates: { lat: 52.3676, lng: 4.9041 } });
  console.log(`  L1(near)=${L1.id} L2(far)=${L2.id} L3(inactive)=${L3.id} L4(noCoords)=${L4.id} L5(manyGifts)=${L5.id} L6(fewGifts)=${L6.id}`);

  // G1: rating_average=5, rating_count=3 — highest-rated-and-most-reviewed at L1.
  const { data: G1 } = await insertGift(L1.id, { label: 'G1 High Rating' });
  await addReviews(G1.id, L1.id, [5, 5, 5]);
  // G2: rating_average=5, rating_count=2 — SAME average as G1, FEWER reviews → must rank after G1.
  const { data: G2 } = await insertGift(L1.id, { label: 'G2 Mid Rating' });
  await addReviews(G2.id, L1.id, [5, 5]);
  // G3: unrated — must rank after both G1 and G2 in Recommended/Highest-rated despite existing and being at the same location (same distance_m as G1/G2).
  const { data: G3 } = await insertGift(L1.id, { label: 'G3 Unrated' });
  // G4: paid_non_refunded_sold_count test — quantity_sold=5 (stale/inflated), but only 2 real non-refunded instances.
  const { data: G4 } = await insertGift(L1.id, { label: 'G4 Sold Count', quantity_sold: 5 });
  await insertInstance(G4.id, L1.id, 'delivered');
  await insertInstance(G4.id, L1.id, 'delivered');
  await insertInstance(G4.id, L1.id, 'refunded');
  // G5: type=offer — gift_type filter target.
  const { data: G5 } = await insertGift(L1.id, { label: 'G5 Offer', type: 'offer', value_cents: null });
  // G6: category=groceries, price=9000 — category+price AND-combination target.
  const { data: G6 } = await insertGift(L1.id, { label: 'G6 Groceries Expensive', category: 'groceries', price_cents: 9000, value_cents: 9000 });
  // G7/G8/G9prefix: search relevance tiering — own literal titles (the
  // "Sunset Dinner" family), NOT RUN_TAG-labeled, since the search test
  // itself must match by exact phrase, independent of the run-scoping
  // mechanism used elsewhere in this script.
  const { data: G7 } = await insertGift(L1.id, { title_nl: 'Sunset Dinner', title_en: 'Sunset Dinner' }); // exact match for query "Sunset Dinner"
  const { data: G8 } = await insertGift(L1.id, { title_nl: 'A Lovely Sunset Dinner Experience', title_en: 'A Lovely Sunset Dinner Experience' }); // substring match, not prefix
  const { data: G9prefix } = await insertGift(L1.id, { title_nl: 'Sunset Dinner Deluxe', title_en: 'Sunset Dinner Deluxe' }); // prefix match
  // G9: at L2 (far) — distance-filter target.
  const { data: G9 } = await insertGift(L2.id, { label: 'G9 Far' });
  await addReviews(G9.id, L2.id, [5]); // one review — L2 rated too, distinguishing L1 vs L2 by rating_COUNT for Places tier
  // G10: at L3 (inactive) — must NEVER appear.
  const { data: G10 } = await insertGift(L3.id, { label: 'G10 At Inactive Location' });
  // G_noCoords: at L4 (no coordinates).
  const { data: G_noCoords } = await insertGift(L4.id, { label: 'G NoCoords' });

  // L5: 2 discoverable gifts, L6: 1 — both unrated, tests the eligible_gift_count Places tie-break tier in isolation.
  await insertGift(L5.id, { label: 'L5 Gift A' });
  await insertGift(L5.id, { label: 'L5 Gift B' });
  await insertGift(L6.id, { label: 'L6 Gift A' });

  console.log(`  G1=${G1.id} G2=${G2.id} G3=${G3.id} G4=${G4.id} G5(offer)=${G5.id} G6(groceries)=${G6.id}`);
  console.log(`  G7(exact)=${G7.id} G8(substring)=${G8.id} G9prefix(prefix)=${G9prefix.id} G9(far)=${G9.id} G10(inactive-loc)=${G10.id} G_noCoords=${G_noCoords.id}`);
  console.log('');

  // Every broad list query below is scoped with `search=${RUN_TAG}` — this
  // DB has 100+ real published gifts (and 70+ locations) accumulated from
  // prior tasks' own smoke tests, and the API's 50-row page cap is a real,
  // correct limit, not something to work around. RUN_TAG appears in every
  // test gift's title and every test location's name (see insertGift/
  // insertLocation), so this reliably isolates just this run's own
  // hand-crafted rows without needing to raise or bypass the cap.
  const scoped = `search=${RUN_TAG}`;

  // ── Part A: locations.active gap fix ─────────────────────────────────────
  console.log('── Part A: deactivated-location gap ─────────────────────');
  const allGifts = await get(`/api/lg/gifts?limit=50&${scoped}`);
  const g10Present = (allGifts.body.gifts ?? []).some((g) => g.id === G10.id);
  check("A gift at an inactive location (G10) does NOT appear in Discover", !g10Present);
  console.log('');

  // ── Part A2: pre-launch QA fix (point 31) — deactivated-taxonomy gap ────
  // Real, live-confirmed bug: a gift linked to a `category_label_id` stayed
  // fully reachable (Detail endpoint + Discover list) even after the label
  // itself was deactivated — Give's own engine already enforced this
  // (`category_active`), Discover never did. Own fresh category_labels row
  // (not a real production one) so this test never touches live taxonomy.
  console.log('── Part A2: deactivated-taxonomy gap (point 31 fix) ─────');
  const { data: eatDrinkMainCategory, error: mainCategoryErr } = await supabaseAdmin
    .from('main_categories').select('id').eq('name', 'Eat & Drink').single();
  if (mainCategoryErr) throw new Error(`lookup main_categories: ${mainCategoryErr.message}`);
  const { data: testLabel, error: testLabelErr } = await supabaseAdmin
    .from('category_labels')
    .insert({ name: `[SMOKE TEST] ${RUN_TAG} Label`, main_category_id: eatDrinkMainCategory.id, is_active: true })
    .select().single();
  if (testLabelErr) throw new Error(`setup test category_labels row: ${testLabelErr.message}`);
  const { data: G11 } = await insertGift(L1.id, { label: 'G11 (taxonomy-gated)', category_label_id: testLabel.id });

  const beforeDeactivate = await get(`/api/lg/gifts/${G11.id}`);
  check('G11 is reachable while its category label is active', beforeDeactivate.status === 200, JSON.stringify(beforeDeactivate.body));

  await supabaseAdmin.from('category_labels').update({ is_active: false }).eq('id', testLabel.id);

  const afterDeactivate = await get(`/api/lg/gifts/${G11.id}`);
  check('G11 is NOT reachable once its category label is deactivated (the real bug this closes)', afterDeactivate.status === 404, JSON.stringify(afterDeactivate.body));

  const listAfterDeactivate = await get(`/api/lg/gifts?limit=50&${scoped}`);
  const g11PresentAfterDeactivate = (listAfterDeactivate.body.gifts ?? []).some((g) => g.id === G11.id);
  check('G11 is also excluded from the Discover LIST once deactivated', !g11PresentAfterDeactivate);

  await supabaseAdmin.from('category_labels').update({ is_active: true }).eq('id', testLabel.id);
  const afterReactivate = await get(`/api/lg/gifts/${G11.id}`);
  check('G11 is reachable again once its label is reactivated (reversible, not a one-way flag)', afterReactivate.status === 200, JSON.stringify(afterReactivate.body));

  const legacyStillWorks = await get(`/api/lg/gifts/${G1.id}`);
  check('A legacy gift with no category_label_id at all is unaffected', legacyStillWorks.status === 200, JSON.stringify(legacyStillWorks.body));
  console.log('');

  // ── Part B: distance filtering ────────────────────────────────────────────
  console.log('── Part B: distance/location filtering ──────────────────');
  const haarlem = await get('/api/lg/reference-location');
  check('GET /api/lg/reference-location returns real Haarlem coordinates', haarlem.status === 200 && haarlem.body.label === 'Haarlem' && typeof haarlem.body.lat === 'number', JSON.stringify(haarlem.body));

  const { lat, lng } = haarlem.body;
  const near30km = await get(`/api/lg/gifts?limit=50&lat=${lat}&lng=${lng}&radius_km=30&${scoped}`);
  const near30Ids = (near30km.body.gifts ?? []).map((g) => g.id);
  check('Within 30km of Haarlem: G1 (L1, ~20km) is included', near30Ids.includes(G1.id));
  check('Within 30km of Haarlem: G9 (L2, ~180km) is EXCLUDED', !near30Ids.includes(G9.id));

  const g1WithDistance = (near30km.body.gifts ?? []).find((g) => g.id === G1.id);
  check('G1 carries a real, plausible distance_m (~15-30km from Haarlem to Amsterdam)',
    g1WithDistance && g1WithDistance.distance_m > 10000 && g1WithDistance.distance_m < 35000,
    JSON.stringify(g1WithDistance?.distance_m));

  const noRadius = await get(`/api/lg/gifts?limit=50&lat=${lat}&lng=${lng}&${scoped}`); // no radius_km = "25+", no cap
  const noRadiusIds = (noRadius.body.gifts ?? []).map((g) => g.id);
  check('Omitting radius_km ("25+ km") includes G9 (far, ~180km) — no cap, not a min-distance filter', noRadiusIds.includes(G9.id));

  const noCoordsWithRadius = near30Ids.includes(G_noCoords.id);
  check('A gift at a location with NO coordinates is excluded when a radius filter is active (cannot prove it\'s in range)', !noCoordsWithRadius);
  console.log('');

  // ── Part C: rating aggregates ──────────────────────────────────────────────
  console.log('── Part C: rating aggregates (live-computed) ────────────');
  const g1Detail = (allGifts.body.gifts ?? []).find((g) => g.id === G1.id);
  check('G1 rating_average=5, rating_count=3 (3 submitted 5-star reviews)', g1Detail?.rating_average === 5 && g1Detail?.rating_count === 3, JSON.stringify(g1Detail));
  const g4Detail = (allGifts.body.gifts ?? []).find((g) => g.id === G4.id);
  check('G4 paid_non_refunded_sold_count=2 (excludes the 1 refunded instance) — DIFFERS from gifts.quantity_sold=5',
    g4Detail?.paid_non_refunded_sold_count === 2, JSON.stringify(g4Detail));
  console.log('');

  // ── Part D: sort contract — Gifts ────────────────────────────────────────
  console.log('── Part D: sort contract — Gifts (real tie-break cases) ──');
  const recommended = await get(`/api/lg/gifts?limit=50&sort=recommended&${scoped}`);
  const recIds = (recommended.body.gifts ?? []).map((g) => g.id);
  const recRank = (id) => recIds.indexOf(id);
  check('Recommended: G1 (avg5,count3) ranks before G2 (avg5,count2) — same avg, rating_count tiebreak', recRank(G1.id) < recRank(G2.id), `G1@${recRank(G1.id)} G2@${recRank(G2.id)}`);
  check('Recommended: G2 (rated) ranks before G3 (unrated) — unrated-last rule', recRank(G2.id) < recRank(G3.id), `G2@${recRank(G2.id)} G3@${recRank(G3.id)}`);

  const highestRated = await get(`/api/lg/gifts?limit=50&sort=highest_rated&${scoped}`);
  const hrIds = (highestRated.body.gifts ?? []).map((g) => g.id);
  const hrRank = (id) => hrIds.indexOf(id);
  check('Highest rated: G1 before G2 before G3 (same tie-break chain minus sold_count/created_at)', hrRank(G1.id) < hrRank(G2.id) && hrRank(G2.id) < hrRank(G3.id), JSON.stringify({ G1: hrRank(G1.id), G2: hrRank(G2.id), G3: hrRank(G3.id) }));

  const nearestSorted = await get(`/api/lg/gifts?limit=50&lat=${lat}&lng=${lng}&sort=nearest&${scoped}`);
  const nearIds = (nearestSorted.body.gifts ?? []).map((g) => g.id);
  const nearRank = (id) => nearIds.indexOf(id);
  check('Nearest: G1 (L1, near) ranks before G9 (L2, far)', nearRank(G1.id) < nearRank(G9.id), `G1@${nearRank(G1.id)} G9@${nearRank(G9.id)}`);
  check('Nearest: within the SAME location (tied distance), falls through to Recommended chain — G1 before G3', nearRank(G1.id) < nearRank(G3.id), `G1@${nearRank(G1.id)} G3@${nearRank(G3.id)}`);
  console.log('');

  // ── Part D: sort contract — Places ───────────────────────────────────────
  console.log('── Part D: sort contract — Places ───────────────────────');
  const places = await get(`/api/lg/places?limit=50&${scoped}`);
  const placeIds = (places.body.places ?? []).map((p) => p.id);
  const placeRank = (id) => placeIds.indexOf(id);
  check('Places default (Recommended): L1 (rated, count=5) ranks before L2 (rated, count=1) — rating_count tiebreak', placeRank(L1.id) < placeRank(L2.id), `L1@${placeRank(L1.id)} L2@${placeRank(L2.id)}`);
  check('Places default (Recommended): L2 (rated) ranks before L5/L6 (unrated) — unrated-last', placeRank(L2.id) < placeRank(L5.id) && placeRank(L2.id) < placeRank(L6.id));
  check('Places default (Recommended), both unrated (tied through rating tiers): L5 (2 eligible gifts) ranks before L6 (1) — eligible_gift_count tiebreak', placeRank(L5.id) < placeRank(L6.id), `L5@${placeRank(L5.id)} L6@${placeRank(L6.id)}`);

  const placesNearest = await get(`/api/lg/places?limit=50&lat=${lat}&lng=${lng}&sort=nearest&${scoped}`);
  const placesNearIds = (placesNearest.body.places ?? []).map((p) => p.id);
  check('Places Nearest: L1 (near) ranks before L2 (far)', placesNearIds.indexOf(L1.id) < placesNearIds.indexOf(L2.id));
  console.log('');

  // ── Part E: filters (AND combination) ────────────────────────────────────
  console.log('── Part E: filters combine with AND ─────────────────────');
  const catAndPrice = await get(`/api/lg/gifts?limit=50&category=groceries&price_min=8000&${scoped}`);
  const catAndPriceIds = (catAndPrice.body.gifts ?? []).map((g) => g.id);
  check('category=groceries AND price_min=8000 returns ONLY G6 (not G1, which is eat_drink/cheap)',
    catAndPriceIds.includes(G6.id) && !catAndPriceIds.includes(G1.id) && catAndPriceIds.length === 1, JSON.stringify(catAndPriceIds));

  const giftTypeFilter = await get(`/api/lg/gifts?limit=50&gift_type=offer&category=eat_drink&${scoped}`);
  const offerIds = (giftTypeFilter.body.gifts ?? []).map((g) => g.id);
  check('gift_type=offer returns G5 (offer) but not G1 (value)', offerIds.includes(G5.id) && !offerIds.includes(G1.id));
  console.log('');

  // ── Part F: search relevance tiering ─────────────────────────────────────
  console.log('── Part F: search relevance tiering ─────────────────────');
  const search = await get(`/api/lg/gifts?limit=50&search=${encodeURIComponent('Sunset Dinner')}`);
  const searchIds = (search.body.gifts ?? []).map((g) => g.id);
  const searchRank = (id) => searchIds.indexOf(id);
  check('Search "Sunset Dinner": all three variants match', searchIds.includes(G7.id) && searchIds.includes(G9prefix.id) && searchIds.includes(G8.id));
  check('Search relevance: EXACT match (G7) ranks before PREFIX match (G9prefix)', searchRank(G7.id) < searchRank(G9prefix.id), `G7@${searchRank(G7.id)} prefix@${searchRank(G9prefix.id)}`);
  check('Search relevance: PREFIX match ranks before SUBSTRING match (G8)', searchRank(G9prefix.id) < searchRank(G8.id), `prefix@${searchRank(G9prefix.id)} G8@${searchRank(G8.id)}`);
  console.log('');

  // ── Part G: Places endpoint eligibility + filter narrowing ───────────────
  console.log('── Part G: Places — eligibility + filter narrowing ──────');
  const allPlaces = await get(`/api/lg/places?limit=50&${scoped}`);
  const allPlaceIds = (allPlaces.body.places ?? []).map((p) => p.id);
  check('L3 (inactive, its only gift G10) does NOT appear in Places at all', !allPlaceIds.includes(L3.id));

  const placesGroceries = await get(`/api/lg/places?limit=50&category=groceries&${scoped}`);
  const groceriesPlaceIds = (placesGroceries.body.places ?? []).map((p) => p.id);
  check('Places filtered by category=groceries: only L1 (has G6, groceries) qualifies, not L2/L5/L6 (no groceries gifts)',
    groceriesPlaceIds.includes(L1.id) && !groceriesPlaceIds.includes(L2.id) && !groceriesPlaceIds.includes(L5.id), JSON.stringify(groceriesPlaceIds));
  const l1Groceries = (placesGroceries.body.places ?? []).find((p) => p.id === L1.id);
  check('L1\'s eligible_gift_count under category=groceries filter is 1 (just G6), not its full gift count', l1Groceries?.eligible_gift_count === 1, JSON.stringify(l1Groceries));
  console.log('');

  // ── Pagination stability ─────────────────────────────────────────────────
  console.log('── Pagination stability ──────────────────────────────────');
  const page1 = await get(`/api/lg/gifts?limit=4&page=1&category=eat_drink&sort=recommended`);
  const page2 = await get(`/api/lg/gifts?limit=4&page=2&category=eat_drink&sort=recommended`);
  const page1Ids = (page1.body.gifts ?? []).map((g) => g.id);
  const page2Ids = (page2.body.gifts ?? []).map((g) => g.id);
  const overlap = page1Ids.filter((id) => page2Ids.includes(id));
  check('Page 1 and page 2 share no rows (no duplication)', overlap.length === 0, JSON.stringify(overlap));
  check('Page 1 has exactly `limit` rows', page1Ids.length === 4, `got ${page1Ids.length}`);

  const page1Again = await get(`/api/lg/gifts?limit=4&page=1&category=eat_drink&sort=recommended`);
  const page1AgainIds = (page1Again.body.gifts ?? []).map((g) => g.id);
  check('Re-fetching page 1 returns the IDENTICAL row order (stable, id-ASC-backed pagination)', JSON.stringify(page1Ids) === JSON.stringify(page1AgainIds), JSON.stringify({ page1Ids, page1AgainIds }));
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log(`  Test data created this run (not cleaned up, per this project's established convention):`);
  console.log(`    locations: L1=${L1.id} L2=${L2.id} L3=${L3.id} L4=${L4.id} L5=${L5.id} L6=${L6.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
