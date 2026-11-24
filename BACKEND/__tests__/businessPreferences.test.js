/**
 * Zaakvoorkeuren (client answer 10, migration 235): 19 preferences in five groups, existing identifiers, save replaces the set,
 * unknown keys refused, works (read-only) before the migration is applied.
 * Run: node --test --experimental-test-module-mocks __tests__/businessPreferences.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const svc = await import('../services/business.preferences.service.js');
const KEYS = svc.BUSINESS_PREFERENCE_GROUPS.flatMap((g) => g.options);

beforeEach(() => {
  db.reset(); seedBusiness();
  db.seed('give3_options', KEYS.map(([kind, key], i) => ({ id: `opt-${i}`, kind, key, label_nl: `NL ${key}`, label_en: `EN ${key}`, active: true })));
  db.seed('location_give_options', []);
});

test('the approved layout: 19 preferences in 5 groups, in the approved order', () => {
  assert.equal(KEYS.length, 19);
  assert.deepEqual(svc.BUSINESS_PREFERENCE_GROUPS.map((g) => [g.label_nl, g.options.length]), [['Locatie & kenmerken', 5], ['Omgeving', 3], ['Toegankelijkheid', 3], ['Voorzieningen', 4], ['Uitvoering', 4]]);
  assert.deepEqual(svc.BUSINESS_PREFERENCE_GROUPS.at(-1).options[0], ['service', 'on_site']);
});

test('read: groups with counts; save replaces the set exactly', async () => {
  let out = await svc.getBusinessPreferences(IDS.location);
  assert.equal(out.available, true);
  assert.deepEqual(out.groups.map((g) => [g.selected_count, g.total]), [[0, 5], [0, 3], [0, 3], [0, 4], [0, 4]]);
  out = await svc.saveBusinessPreferences(IDS.location, ['environment.water', 'facility.terrace', 'service.pickup'], 'user-1');
  assert.deepEqual(out.groups.map((g) => g.selected_count), [2, 0, 0, 0, 1]);
  out = await svc.saveBusinessPreferences(IDS.location, ['service.pickup', 'service.on_site']);
  assert.deepEqual(out.groups.map((g) => g.selected_count), [0, 0, 0, 0, 2]);
  assert.equal(db.rows('location_give_options').length, 2);
  assert.ok(db.rows('location_give_options').every((r) => r.location_id === IDS.location));
});

test('unknown or non-preference keys are refused and nothing changes', async () => {
  await svc.saveBusinessPreferences(IDS.location, ['environment.water']);
  for (const bad of [['diet.vegan'], ['nope'], 'environment.water']) {
    await assert.rejects(() => svc.saveBusinessPreferences(IDS.location, bad), (e) => ['unknown_preference', 'invalid_preferences'].includes(e.code));
  }
  assert.equal(db.rows('location_give_options').length, 1);
});

test('the choice is per location', async () => {
  await svc.saveBusinessPreferences(IDS.location, ['facility.parking']);
  const other = await svc.getBusinessPreferences(IDS.foreignLocation);
  assert.equal(other.groups.reduce((n, g) => n + g.selected_count, 0), 0);
});
