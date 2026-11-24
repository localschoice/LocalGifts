/**
 * Pre-deploy crawl (23 Nov 2026): every live location had weekly_hours NULL and the business hours screen crashed on it.
 * Run: node --test --experimental-test-module-mocks __tests__/hours.legacyWeek.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { getHoursForBusiness } = await import('../services/business.profile.service.js');
beforeEach(() => { db.reset(); seedBusiness(); });

test('weekly_hours NULL: the week is derived from opening_hours, always all seven days', async () => {
  const loc = db.rows('locations').find((l) => l.id === IDS.location);
  Object.assign(loc, { weekly_hours: null, timezone: null, opening_hours: { monday: '09:00-18:00', tuesday: 'Closed' } });
  db.seed('location_profile_change_requests', []);
  const out = await getHoursForBusiness(IDS.location);
  assert.deepEqual(Object.keys(out.weekly_hours).sort(), ['friday', 'monday', 'saturday', 'sunday', 'thursday', 'tuesday', 'wednesday']);
  assert.deepEqual(out.weekly_hours.monday, [{ open: '09:00', close: '18:00' }]);
  assert.deepEqual(out.weekly_hours.tuesday, []);
  assert.equal(out.timezone, 'Europe/Amsterdam');
});

test('nothing at all set: an empty (all closed) week, never null', async () => {
  const loc = db.rows('locations').find((l) => l.id === IDS.location);
  Object.assign(loc, { weekly_hours: null, opening_hours: null });
  db.seed('location_profile_change_requests', []);
  const out = await getHoursForBusiness(IDS.location);
  assert.ok(Object.values(out.weekly_hours).every((d) => Array.isArray(d) && d.length === 0));
});
