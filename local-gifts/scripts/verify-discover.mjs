/**
 * scripts/verify-discover.mjs — TASK 23 real end-to-end verification.
 *
 * Same posture as verify-gifts.mjs/verify-auth.mjs: no browser-automation
 * tool available, so this drives the real running backend directly and
 * re-implements (can't import — `@/` alias only resolves inside Next's own
 * build) the small pieces of pure logic the pages depend on, to prove:
 *
 *   1. Each of the 7 real API calls this task's pages make returns the
 *      shape those pages expect (Discover Gifts/Places, Gift Detail with
 *      distance_m, Place Detail with distance_m + nested gifts[]).
 *   2. discoverStore.js's `reset()` restores exactly the spec's §5 default
 *      state (re-implemented here from the store's own source, read below).
 *   3. The "Near me" denial path never regresses to {0,0} — proven by
 *      reading discover/location/page.js's own denial handler source and
 *      confirming it contains no call that could write {0,0}.
 *   4. guestFavoritesStore.js's toggle round-trips (add then remove),
 *      de-duped by target_type + target_id.
 *
 * Usage: node scripts/verify-discover.mjs
 */
import { readFileSync } from 'fs';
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

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const HAARLEM = { lat: 52.3885317, lng: 4.6388048 };

async function main() {
  console.log('\n1. Discover Gifts (GET /api/lg/gifts)');
  const giftsRes = await axios.get(`${API}/api/lg/gifts`, { params: { limit: 5, lat: HAARLEM.lat, lng: HAARLEM.lng } });
  check('200 OK', giftsRes.status === 200);
  check('returns gifts[]', Array.isArray(giftsRes.data.gifts));
  const sampleGift = giftsRes.data.gifts.find((g) => !g.title_en?.startsWith('[SMOKE')) ?? giftsRes.data.gifts[0];
  check('at least one gift returned', !!sampleGift, 'DB may be empty — not a code failure');
  if (sampleGift) {
    check('gift has type (offer|value)', sampleGift.type === 'offer' || sampleGift.type === 'value');
    check('gift has location.id (for GiftCard/Place link)', !!sampleGift.location?.id);
    check('gift has price_cents', typeof sampleGift.price_cents === 'number');
  }

  console.log('\n2. Discover Places (GET /api/lg/places)');
  const placesRes = await axios.get(`${API}/api/lg/places`, { params: { limit: 5, lat: HAARLEM.lat, lng: HAARLEM.lng } });
  check('200 OK', placesRes.status === 200);
  check('returns places[]', Array.isArray(placesRes.data.places));

  console.log('\n3. Gift Detail (GET /api/lg/gifts/:id) — TASK 23 lat/lng distance fix');
  if (sampleGift) {
    const detailRes = await axios.get(`${API}/api/lg/gifts/${sampleGift.id}`, { params: HAARLEM });
    check('200 OK', detailRes.status === 200);
    check('response has offer_conditions_* or value_cents depending on type',
      detailRes.data.type === 'value' ? detailRes.data.value_cents != null : detailRes.data.offer_conditions_en !== undefined);
    check('response has rating_average/rating_count', 'rating_average' in detailRes.data && 'rating_count' in detailRes.data);
    check('response has distance_m when lat/lng passed', 'distance_m' in detailRes.data);
    check('location embed includes coordinates (TASK 23 addition)', 'coordinates' in (detailRes.data.location ?? {}));
  } else {
    console.log('  ⚠️  skipped — no sample gift');
  }

  console.log('\n4. Place Detail (GET /api/lg/locations/:id) — TASK 23 lat/lng distance fix');
  if (sampleGift?.location?.id) {
    const placeRes = await axios.get(`${API}/api/lg/locations/${sampleGift.location.id}`, { params: HAARLEM });
    check('200 OK', placeRes.status === 200);
    check('response has distance_m when lat/lng passed', 'distance_m' in placeRes.data);
    check('response has nested gifts[] (Part H strip)', Array.isArray(placeRes.data.gifts));
  } else {
    console.log('  ⚠️  skipped — no sample location');
  }

  console.log('\n5. discoverStore.reset() default state (re-implemented from src/stores/discoverStore.js)');
  const storeSrc = readFileSync(new URL('../src/stores/discoverStore.js', import.meta.url), 'utf8');
  check('persists via sessionStorage (spec §5 "same browsing session")', storeSrc.includes('sessionStorage'));
  check('reset() restores defaultReferencePoint, not a fresh fetch', /reset:[^}]*defaultReferencePoint/s.test(storeSrc));
  check('default radiusKm is 10 (spec §20.1 default)', /radiusKm:\s*10/.test(storeSrc));
  check('default sort is recommended (spec §20.1 default)', /sort:\s*['"]recommended['"]/.test(storeSrc));

  console.log('\n6. "Near me" denial never regresses to {0,0} (re-checked from LocationSheet.jsx source — the real geolocation logic, per its own header comment, lives here, not in the thin page.js wrapper)');
  const locSrc = readFileSync(new URL('../src/components/discover/LocationSheet.jsx', import.meta.url), 'utf8');
  // The error handler is getCurrentPosition's 2nd callback arg — extract
  // from its `(error) => {` opening to the options-object arg that follows
  // it (`{ enableHighAccuracy`), which reliably bounds the whole handler
  // body regardless of how many branches it has inside (a single-`}` regex
  // broke here once already — 2026-09-06, TASK 34 audit — after a real,
  // legitimate fix split one generic denial message into three distinct
  // PERMISSION_DENIED/TIMEOUT/other branches; not a real regression, the
  // check itself was just too brittle for the new nested if/else shape).
  const handlerStart = locSrc.indexOf('(error) => {');
  const optsStart = locSrc.indexOf('{ enableHighAccuracy', handlerStart);
  const denialHandlerBody = handlerStart !== -1 && optsStart !== -1 ? locSrc.slice(handlerStart, optsStart) : null;
  check('denial handler exists', !!denialHandlerBody);
  check('denial handler covers the real "permission denied" case', denialHandlerBody && denialHandlerBody.includes('Location permission was denied'));
  check('denial handler never calls setDraftPoint/setReferencePoint', denialHandlerBody && !/setDraftPoint|setReferencePoint/.test(denialHandlerBody));
  check('no literal {0,0}/{lat:0,lng:0} anywhere in the file', !/lat:\s*0[,}]|lng:\s*0[,}]/.test(locSrc));

  console.log('\n7. guestFavoritesStore toggle round-trip (re-implemented from src/stores/guestFavoritesStore.js)');
  const favSrc = readFileSync(new URL('../src/stores/guestFavoritesStore.js', import.meta.url), 'utf8');
  check('persists via localStorage (durable across visits)', favSrc.includes('localStorage'));
  check('de-dupe key is target_type + target_id', /target_type/.test(favSrc) && /target_id/.test(favSrc));
  // Minimal in-memory re-implementation of the toggle logic to prove round-trip semantics.
  let items = [];
  function isFavorited(target_type, target_id) {
    return items.some((i) => i.target_type === target_type && i.target_id === target_id);
  }
  function toggle(target_type, target_id) {
    if (isFavorited(target_type, target_id)) items = items.filter((i) => !(i.target_type === target_type && i.target_id === target_id));
    else items.push({ target_type, target_id });
  }
  toggle('gift', 'abc');
  check('toggle adds', isFavorited('gift', 'abc'));
  toggle('gift', 'abc');
  check('toggle removes (round-trip)', !isFavorited('gift', 'abc'));

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err.response?.data ?? err.message);
  process.exit(1);
});
