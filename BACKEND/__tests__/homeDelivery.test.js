/**
 * Home Delivery (migration 227): the pure rules — PC4 / postcode parsing, settings validation, the 15-minute staffed intake, the
 * bookable moments, request validation (purchase-PC4 match) and the hard expiry. No database.
 * Run: node --test --experimental-test-module-mocks __tests__/homeDelivery.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => ({}) } });
const d = await import('../services/lg.homeDelivery.service.js');

// Amsterdam is UTC+1 in November.
const at = (local) => new Date(`${local}+01:00`);
const week = (periods) => Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((k) => [k, periods]));
const restaurant = { timezone: 'Europe/Amsterdam', weekly_hours: week([{ open: '12:00', close: '22:00' }]), special_dates: [] };

test('PC4 and postcode parsing', () => {
  assert.equal(d.normalizePc4(' 1017 '), '1017');
  assert.equal(d.normalizePc4('0123'), null);
  assert.equal(d.normalizePc4('101'), null);
  assert.equal(d.normalizePostcode('1017cj'), '1017 CJ');
  assert.equal(d.normalizePostcode('1017 CJ'), '1017 CJ');
  assert.equal(d.normalizePostcode('1017 SS'), null);
  assert.equal(d.normalizePostcode('1017'), null);
});

test('settings: validated, cleaned, and complete before switching on', () => {
  const ok = d.normalizeSettings({ enabled: true, pc4_areas: '1018, 1017 1017', delivery_days: ['friday', 'monday'], delivery_windows: [{ start: '19:00', end: '21:00' }, { start: '17:00', end: '19:00' }], min_notice_hours: 24 });
  assert.deepEqual(ok.value.pc4_areas, ['1017', '1018']);
  assert.deepEqual(ok.value.delivery_days, ['monday', 'friday']);
  assert.equal(ok.value.delivery_windows[0].start, '17:00');
  assert.equal(d.normalizeSettings({ enabled: true, pc4_areas: ['1017'], delivery_days: [], delivery_windows: [] }).error, 'incomplete_settings');
  assert.equal(d.normalizeSettings({ pc4_areas: ['abcd'] }).error, 'invalid_pc4_area');
  assert.equal(d.normalizeSettings({ delivery_windows: [{ start: '19:00', end: '18:00' }] }).error, 'invalid_window');
  assert.equal(d.normalizeSettings({ min_notice_hours: -1 }).error, 'invalid_notice');
  assert.equal(d.normalizeSettings({ enabled: false }).value.enabled, false); // switching off never needs the rest
});

test('on sale only for an Offer with both switches on and at least one area', () => {
  const settings = { enabled: true, pc4_areas: ['1017'] };
  assert.equal(d.isDeliveryOnSale({ type: 'offer', delivery_enabled: true }, settings), true);
  assert.equal(d.isDeliveryOnSale({ type: 'value', delivery_enabled: true }, settings), false);
  assert.equal(d.isDeliveryOnSale({ type: 'offer', delivery_enabled: false }, settings), false);
  assert.equal(d.isDeliveryOnSale({ type: 'offer', delivery_enabled: true }, { enabled: false, pc4_areas: ['1017'] }), false);
  assert.equal(d.isDeliveryOnSale({ type: 'offer', delivery_enabled: true }, { enabled: true, pc4_areas: [] }), false);
});

test('intake: open only inside opening hours with at least 15 minutes left', () => {
  assert.equal(d.requestIntake(restaurant, at('2026-11-18T18:00:00')).open, true);
  assert.equal(d.requestIntake(restaurant, at('2026-11-18T21:45:00')).open, true); // exactly 15 left
  const late = d.requestIntake(restaurant, at('2026-11-18T21:46:00')); // 14 left
  assert.equal(late.open, false);
  assert.deepEqual(late.reopens, { date: '2026-11-19', time: '12:00' });
  const morning = d.requestIntake(restaurant, at('2026-11-18T09:00:00'));
  assert.equal(morning.open, false);
  assert.deepEqual(morning.reopens, { date: '2026-11-18', time: '12:00' });
  const closedDay = { ...restaurant, special_dates: [{ date: '2026-11-18', closed: true }] };
  assert.equal(d.requestIntake(closedDay, at('2026-11-18T18:00:00')).open, false);
});

test('intake: overnight opening hours', () => {
  const bar = { timezone: 'Europe/Amsterdam', weekly_hours: week([{ open: '18:00', close: '02:00' }]), special_dates: [] };
  assert.equal(d.requestIntake(bar, at('2026-11-18T23:30:00')).open, true);
  assert.equal(d.requestIntake(bar, at('2026-11-19T01:40:00')).open, true);
  assert.equal(d.requestIntake(bar, at('2026-11-19T01:50:00')).open, false);
});

const snapshot = { delivery_days: ['friday', 'saturday'], delivery_windows: [{ start: '17:00', end: '19:00' }, { start: '19:00', end: '21:00' }], min_notice_hours: 24 };

test('moments: only delivery days, respecting the minimum notice', () => {
  // Thursday 19 Nov 18:00 -> earliest Friday 20 Nov 18:00: the 17:00 window is too soon, 19:00 is fine.
  const m = d.availableMoments(snapshot, at('2026-11-19T18:00:00'));
  assert.equal(m[0].date, '2026-11-20');
  assert.deepEqual(m[0].windows.map((w) => w.start), ['19:00']);
  assert.equal(m[1].date, '2026-11-21');
  assert.equal(m[1].windows.length, 2);
  assert.ok(m.every((x) => ['2026-11-20', '2026-11-21', '2026-11-27', '2026-11-28', '2026-12-04', '2026-12-05', '2026-12-11', '2026-12-12'].includes(x.date)));
});

const entitlement = { recipient_pc4: '1017', snapshot };
const good = { postcode: '1017 cj', house_number: '582', phone: '06 1234 5678', date: '2026-11-21', window_start: '17:00', window_end: '19:00' };

test('request: valid input is cleaned', () => {
  const r = d.validateRequestBody(good, entitlement, at('2026-11-19T18:00:00'));
  assert.equal(r.error, undefined);
  assert.equal(r.value.full_postcode, '1017 CJ');
  assert.equal(r.value.phone, '0612345678');
});

test('request: postcode must be in the PC4 verified at purchase; no other area slips through', () => {
  assert.equal(d.validateRequestBody({ ...good, postcode: '1018 AB' }, entitlement, at('2026-11-19T18:00:00')).error, 'postcode_area_mismatch');
  assert.equal(d.validateRequestBody({ ...good, postcode: 'x' }, entitlement, at('2026-11-19T18:00:00')).error, 'invalid_postcode');
});

test('request: moment, house number and phone are checked against the snapshot', () => {
  const now = at('2026-11-19T18:00:00');
  assert.equal(d.validateRequestBody({ ...good, date: '2026-11-20', window_start: '17:00', window_end: '19:00' }, entitlement, now).error, 'moment_unavailable'); // too soon
  assert.equal(d.validateRequestBody({ ...good, date: '2026-11-23' }, entitlement, now).error, 'moment_unavailable'); // Monday
  assert.equal(d.validateRequestBody({ ...good, window_start: '12:00', window_end: '13:00' }, entitlement, now).error, 'moment_unavailable');
  assert.equal(d.validateRequestBody({ ...good, house_number: '0' }, entitlement, now).error, 'invalid_house_number');
  assert.equal(d.validateRequestBody({ ...good, phone: '123' }, entitlement, now).error, 'invalid_phone');
});

test('hard expiry: a requested request is expired at expires_at, whatever the stored status says', () => {
  const r = { status: 'requested', expires_at: '2026-11-19T17:15:00Z' };
  assert.equal(d.effectiveStatus(r, new Date('2026-11-19T17:14:59Z')), 'requested');
  assert.equal(d.effectiveStatus(r, new Date('2026-11-19T17:15:00Z')), 'expired');
  assert.equal(d.effectiveStatus({ ...r, status: 'confirmed' }, new Date('2026-11-20T00:00:00Z')), 'confirmed');
});

test('A4: only the next valid action per status; no skipped stages', () => {
  assert.deepEqual(d.allowedActions('requested').sort(), ['accept', 'decline']);
  assert.deepEqual(d.allowedActions('confirmed').sort(), ['cancel', 'start_preparing']);
  assert.deepEqual(d.allowedActions('preparing').sort(), ['cancel', 'issue', 'on_the_way']);
  assert.deepEqual(d.allowedActions('on_the_way').sort(), ['delivered', 'issue']);
  for (const terminal of ['delivered', 'declined', 'expired', 'cancelled', 'delivery_issue', 'completed']) assert.deepEqual(d.allowedActions(terminal), [], terminal);
  assert.equal(d.TRANSITIONS.accept.deadline, true);
  assert.equal(d.TRANSITIONS.decline.deadline, true);
  assert.ok(!d.TRANSITIONS.delivered.deadline);
});

test('A4: active order attempts block a new one; finished ones do not', () => {
  assert.deepEqual([...d.ACTIVE].sort(), ['confirmed', 'on_the_way', 'preparing', 'requested']);
  for (const s of ['declined', 'expired', 'cancelled', 'delivery_issue', 'delivered']) assert.ok(!d.ACTIVE.includes(s));
});
