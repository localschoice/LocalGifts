/**
 * Store Page refinement V2 (client 25 Nov 2026): "Wat je hier kunt vinden" = three business-level rows (offer / features / options),
 * only selected + active values, de-duplicated, empty rows empty, fulfilment in the fixed order, never Gift claims.
 * Run: node --test --experimental-test-module-mocks __tests__/storeFacts.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const { getStoreFacts } = await import('../services/lg.public.service.js');

const OPT = (kind, key, nl, en, active = true) => ({ id: `${kind}.${key}`, kind, key, label_nl: nl, label_en: en, active });
const LOC = 'loc-sf';
beforeEach(() => {
  db.reset();
  db.seed('give3_options', [
    OPT('facility', 'terrace', 'Terras', 'Outdoor Seating'), OPT('accessibility', 'wheelchair', 'Rolstoelvriendelijk', 'Wheelchair Accessible'),
    OPT('environment', 'indoors', 'Binnen', 'Indoor'), OPT('environment', 'water', 'Aan het water', 'Waterfront', false),
    OPT('service', 'on_site', 'In de zaak', 'At the Business'), OPT('service', 'pickup', 'Afhalen', 'Pickup'), OPT('service', 'delivery', 'Bezorgen', 'Delivery'), OPT('service', 'at_home', 'Aan huis', "At the Customer's Location"),
  ]);
});
const choose = (...ids) => db.seed('location_give_options', ids.map((option_id) => ({ location_id: LOC, option_id })));

test('offer = Admin "Hier kom je voor" items (de-duplicated); features = selected preferences; options in the fixed order', async () => {
  choose('facility.terrace', 'accessibility.wheelchair', 'environment.indoors', 'service.delivery', 'service.on_site', 'service.at_home');
  const f = await getStoreFacts(LOC, { findHere: [{ key: 'lunch', label_nl: 'Lunch', label_en: 'Lunch' }, { key: 'dinner', label_nl: 'Diner', label_en: 'Dinner' }, { key: 'dinner2', label_nl: 'Diner', label_en: 'Dinner' }], mainCategory: { name: 'Eat & Drink', name_nl: 'Eten & Drinken', slug: 'eat-drink', is_active: true } });
  assert.deepEqual(f.offer.map((o) => o.label_nl), ['Lunch', 'Diner']);
  assert.deepEqual(f.features.map((o) => o.label_nl), ['Rolstoelvriendelijk', 'Terras', 'Binnen']);
  assert.deepEqual(f.options, ['on_site', 'delivery', 'at_home']);
  assert.equal(f.category_key, 'eat_drink');
});

test('no "Hier kom je voor": offer falls back to the main category; a switched-off option never shows; nothing chosen = empty rows', async () => {
  choose('environment.water');
  const f = await getStoreFacts(LOC, { findHere: [], mainCategory: { name: 'Shops', name_nl: 'Winkels', slug: 'shops', is_active: true } });
  assert.deepEqual(f.offer.map((o) => [o.label_nl, o.label_en]), [['Winkels', 'Shops']]);
  assert.deepEqual(f.features, []);
  assert.deepEqual(f.options, []);
  assert.equal(f.category_key, 'shops');
});

test('inactive main category and no data = every row empty (the page hides the section)', async () => {
  const f = await getStoreFacts(LOC, { findHere: [], mainCategory: { name: 'Old', slug: 'old', is_active: false } });
  assert.deepEqual([f.offer, f.features, f.options, f.category_key], [[], [], [], null]);
});

test('all four categories map to their colour key', async () => {
  for (const [slug, key] of [['shops', 'shops'], ['eat-drink', 'eat_drink'], ['experiences', 'experiences'], ['services-care', 'services_care']]) {
    assert.equal((await getStoreFacts(LOC, { mainCategory: { name: 'x', slug, is_active: true } })).category_key, key);
  }
});
