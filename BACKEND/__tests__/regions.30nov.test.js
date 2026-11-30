/**
 * Nationwide regions (client letter 30 Nov 2026, migration 252): the region / place selection filter shared by Discover, Home and Give,
 * the public region list (NL/EN names, inactive regions shown but not selectable, pre-252 fallback) and Give matching inside a selection.
 * Run: node --test --experimental-test-module-mocks __tests__/regions.30nov.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/voucherHarness.js';

const { parseIdList, regionSelectionFromQuery, inRegionSelection, hasRegionSelection, placeOfLocation } = await import('../lib/regionFilter.js');
const { applyLocationSelection, withDistance, resolveReferencePoint } = await import('../services/lg.public.service.js');
const { shapeRegions, regionShortName } = await import('../services/lg.regions.service.js');
const { matchGive3 } = await import('../services/lg.give3.service.js');
const { emptyStep2 } = await import('../services/lg.give3.step2.service.js');

const HAARLEM_AREA = '0680b788-add2-4f1f-aa46-1a2769379599';
const AMS_AREA = '7a520708-c7d7-4ffb-880f-225322c3f252';
const HAARLEM = '0ebcf0c1-31b3-47fc-9c02-2dbd8c37747d';
const ZANDVOORT = '6cebdd24-ac62-4c19-92c2-cea93773d50f';
const AMSTERDAM = '11111111-2222-4333-8444-555555555555';

test('parseIdList keeps unique valid uuids only (case-insensitive), from a csv or an array', () => {
  assert.deepEqual(parseIdList(`${HAARLEM}, ${HAARLEM.toUpperCase()},nope,`), [HAARLEM]);
  assert.deepEqual(parseIdList([ZANDVOORT, 'x']), [ZANDVOORT]);
  assert.deepEqual(parseIdList(undefined), []);
  assert.equal(regionSelectionFromQuery({ city_ids: 'bad' }), null, 'nothing valid = no selection (no filter)');
  assert.deepEqual(regionSelectionFromQuery({ area_ids: HAARLEM_AREA }), { cityIds: [], areaIds: [HAARLEM_AREA] });
});

test('inRegionSelection: whole region, several places, either one; no place never matches a selection', () => {
  const region = { cityIds: [], areaIds: [HAARLEM_AREA] };
  assert.equal(inRegionSelection({ cityId: ZANDVOORT, areaId: HAARLEM_AREA }, region), true);
  assert.equal(inRegionSelection({ cityId: AMSTERDAM, areaId: AMS_AREA }, region), false);
  const places = { cityIds: [HAARLEM, ZANDVOORT], areaIds: [] };
  assert.equal(inRegionSelection({ cityId: ZANDVOORT, areaId: HAARLEM_AREA }, places), true);
  assert.equal(inRegionSelection({ cityId: '6cebdd24-ac62-4c19-92c2-cea93773d50e', areaId: HAARLEM_AREA }, places), false, 'another place in the same region is not selected');
  assert.equal(inRegionSelection({ cityId: AMSTERDAM, areaId: AMS_AREA }, { cityIds: [HAARLEM], areaIds: [AMS_AREA] }), true, 'region OR place');
  assert.equal(inRegionSelection({ cityId: null, areaId: null }, region), false);
  assert.equal(inRegionSelection({ cityId: null, areaId: null }, null), true, 'no selection = everything');
  assert.equal(hasRegionSelection({ cityIds: [], areaIds: [] }), false);
  assert.deepEqual(placeOfLocation({ city_id: HAARLEM, city: { name: 'Haarlem', area_id: HAARLEM_AREA } }), { cityId: HAARLEM, areaId: HAARLEM_AREA });
});

test('applyLocationSelection: a selection replaces the 50 km wide-area cap; an explicit radius still applies; no selection = radius filter as before', () => {
  const loc = (id, cityId, areaId, lat, lng) => ({ id, location: { city_id: cityId, city: { area_id: areaId }, coordinates: { lat, lng } } });
  const rows = [
    loc('haarlem', HAARLEM, HAARLEM_AREA, 52.3885, 4.6388),
    loc('zandvoort', ZANDVOORT, HAARLEM_AREA, 52.3595, 4.5350),
    loc('amsterdam', AMSTERDAM, AMS_AREA, 52.3734, 4.9045),
    loc('groningen', null, null, 53.2194, 6.5665),
    loc('no-place', null, null, 52.39, 4.64),
  ];
  const ref = resolveReferencePoint(52.3885, 4.6388);
  const withD = withDistance(rows, ref, (r) => r.location.coordinates);
  const ids = (list) => list.map((r) => r.id).sort();
  assert.deepEqual(ids(applyLocationSelection(withD, ref, undefined, null, (r) => r.location)), ['amsterdam', 'haarlem', 'no-place', 'zandvoort'], 'no selection: 50 km cap (Groningen out)');
  assert.deepEqual(ids(applyLocationSelection(withD, ref, undefined, { cityIds: [], areaIds: [HAARLEM_AREA] }, (r) => r.location)), ['haarlem', 'zandvoort'], 'whole region');
  assert.deepEqual(ids(applyLocationSelection(withD, ref, undefined, { cityIds: [ZANDVOORT, AMSTERDAM], areaIds: [] }, (r) => r.location)), ['amsterdam', 'zandvoort'], 'several places');
  assert.deepEqual(ids(applyLocationSelection(withD, ref, 2, { cityIds: [], areaIds: [HAARLEM_AREA] }, (r) => r.location)), ['haarlem'], 'explicit radius on top of the selection');
});

test('shapeRegions: NL/EN names, short name for the header, places with coordinates, inactive regions kept, places outside NL dropped', () => {
  const areas = [
    { id: 'a1', slug: 'haarlem-coast', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem Area', is_active: true, coordinates: { lat: 52.38, lng: 4.64 } },
    { id: 'a2', slug: 'the-hague-coast', name: 'Regio Den Haag', name_nl: 'Regio Den Haag', name_en: 'The Hague Area', is_active: false, coordinates: null },
  ];
  const cities = [
    { id: 'c2', area_id: 'a1', name: 'Zandvoort', municipality: 'Zandvoort', is_active: true, coordinates: { lat: 52.36, lng: 4.53 } },
    { id: 'c1', area_id: 'a1', name: 'Aerdenhout', municipality: 'Bloemendaal', is_active: true, coordinates: { lat: '52.36', lng: '4.59' } },
    { id: 'c3', area_id: 'a1', name: 'Lahore', is_active: true, coordinates: { lat: 31.56, lng: 74.31 } },
    { id: 'c4', area_id: 'a2', name: 'Delft', municipality: 'Delft', is_active: true, coordinates: { lat: 52.01, lng: 4.36 } },
  ];
  const [denHaag, haarlem] = shapeRegions(areas, cities);
  assert.equal(haarlem.short_name, 'Haarlem');
  assert.equal(denHaag.short_name, 'Den Haag', 'sorted by short name');
  assert.equal(haarlem.is_active, true);
  assert.equal(denHaag.is_active, false, 'inactive region still listed');
  assert.deepEqual(haarlem.places.map((p) => p.name), ['Aerdenhout', 'Zandvoort'], 'sorted, Lahore dropped');
  assert.deepEqual(haarlem.places[0], { id: 'c1', name: 'Aerdenhout', municipality: 'Bloemendaal', lat: 52.36, lng: 4.59, is_active: true });
  assert.equal(denHaag.places.length, 1);
});

test('shapeRegions before migration 252: only the LC live area is selectable, names from `name`', () => {
  const areas = [
    { id: 'a1', slug: 'haarlem-coast', name: 'Haarlem & Coast', is_active: true },
    { id: 'a2', slug: 'rotterdam-area', name: 'Rotterdam Area', is_active: true },
  ];
  const regions = shapeRegions(areas, [], { migrated: false });
  assert.deepEqual(regions.map((r) => [r.short_name, r.is_active]), [['Haarlem', true], ['Rotterdam', false]]);
  assert.equal(regionShortName('Regio Den Haag', 'The Hague Area'), 'Den Haag', 'the short name follows the NL name');
  assert.equal(regionShortName(null, 'Utrecht Area'), 'Utrecht');
});

test('Give matching: a region / place selection keeps only Gifts of businesses inside it, without the 50 km cap', () => {
  const base = { business_live: true, gift_live: true, valid_now: true, sellable: true, location_valid: true, matching_complete: true, category_active: true, categories: new Set(['c']), category: 'c', interestKeys: new Set(), momentKeys: new Set(), rating: 0, review_count: 0, optionTags: new Set() };
  const g = (id, cityId, areaId, km) => ({ ...base, gift_id: id, business_id: `b-${id}`, gift_type: 'offer', price_cents: 2500, city_id: cityId, area_id: areaId, distance_km: km });
  const cands = [g('zandvoort', ZANDVOORT, HAARLEM_AREA, 7), g('amsterdam', AMSTERDAM, AMS_AREA, 18), g('far-haarlem', HAARLEM, HAARLEM_AREA, 80)];
  const run = (region, radius) => matchGive3(cands, { preferenceKeys: new Set(), budget: { minCents: 1, maxCents: null }, radius_km: radius, step2: emptyStep2(), region }, { legacyOccasionIds: new Set() }, []);
  const ids = (r) => r.pool.map((x) => x.gift.gift_id).sort();
  assert.deepEqual(ids(run(null)), ['amsterdam', 'zandvoort'], 'no selection: the 50 km wide area');
  assert.deepEqual(ids(run({ cityIds: [], areaIds: [HAARLEM_AREA] })), ['far-haarlem', 'zandvoort'], 'whole region, no distance cap');
  assert.deepEqual(ids(run({ cityIds: [AMSTERDAM], areaIds: [] })), ['amsterdam']);
  assert.deepEqual(ids(run({ cityIds: [], areaIds: [HAARLEM_AREA] }, 10)), ['zandvoort'], 'explicit radius still applies');
});
