/**
 * #34 / #40 (24 Nov 2026): "Waar te gebruiken?" per Gift. Business Preferences ("Uitvoering") decide which of the four usage options a
 * business may offer; a Gift may only use those (server-side check), "In de zaak" when nothing is chosen yet; Admin may correct freely.
 * Run: node --test --experimental-test-module-mocks __tests__/giftUsageOptions.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { applyUsageOptions } = await import('../services/business.lg.service.js');
const OPTS = ['on_site', 'pickup', 'delivery', 'at_home'].map((key, i) => ({ id: `opt-${key}`, kind: 'service', key, label_nl: key, label_en: key, active: true, display_order: i }));
const prefs = (keys) => db.seed('location_give_options', keys.map((k) => ({ location_id: IDS.location, option_id: `opt-${k}` })));
const run = async (value, opts) => { const f = { usage_options: value }; await applyUsageOptions(f, IDS.location, opts); return f.usage_options; };
const code = async (value, opts) => { try { await run(value, opts); return null; } catch (e) { return e.code; } };

beforeEach(() => { db.reset(); seedBusiness(); db.seed('give3_options', OPTS); });

test('only the options switched on in Business Preferences are allowed; order is normalised and duplicates dropped', async () => {
  prefs(['on_site', 'pickup']);
  assert.deepEqual(await run(['pickup', 'on_site', 'pickup']), ['on_site', 'pickup']);
  assert.equal(await code(['delivery']), 'usage_not_in_preferences');
  assert.equal(await code(['on_site', 'at_home']), 'usage_not_in_preferences');
});

test('nothing chosen in Business Preferences yet: "In de zaak" is the one option', async () => {
  assert.deepEqual(await run(['on_site']), ['on_site']);
  assert.equal(await code(['pickup']), 'usage_not_in_preferences');
});

test('unknown values are refused; empty = not set (null); omitted = untouched', async () => {
  prefs(['on_site']);
  assert.equal(await code(['takeaway']), 'usage_options_invalid');
  assert.equal(await code('on_site'), 'usage_options_invalid');
  assert.equal(await run([]), null);
  assert.equal(await run(null), null);
  const f = {}; await applyUsageOptions(f, IDS.location); assert.ok(!('usage_options' in f));
});

test('delivery and at-home stay separate options; Admin may set any known option', async () => {
  prefs(['delivery']);
  assert.deepEqual(await run(['delivery']), ['delivery']);
  assert.equal(await code(['at_home']), 'usage_not_in_preferences');
  assert.deepEqual(await run(['at_home', 'pickup'], { isAdmin: true }), ['pickup', 'at_home']);
});
