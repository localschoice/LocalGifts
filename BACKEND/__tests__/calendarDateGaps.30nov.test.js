/**
 * Client LG.pdf point 4 (30 Nov 2026): Admin is warned when a yearly-entered calendar date (lunar / announced) is missing for this year or,
 * from 1 September, next year. Rule-based dates never need input and are never listed.
 * Run: node --test --experimental-test-module-mocks __tests__/calendarDateGaps.30nov.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const { findMissingAnnualDates, amsterdamToday, needsYearlyDate } = await import('../lib/calendarDateGaps.js');
const { adminAnnualDateGaps } = await import('../services/giftCalendar.service.js');

const ROWS = [
  { id: 'diwali', name_nl: 'Diwali', name_en: 'Diwali', rule_type: 'explicit_dates', explicit_dates: { 2026: '2026-11-08', 2027: '2027-10-29' }, active: true, in_catalogue: true, is_default: true },
  { id: 'eid', name_nl: 'Suikerfeest', name_en: 'Eid al-Fitr', rule_type: 'explicit_dates', explicit_dates: { 2026: '2026-03-20' }, active: true, in_catalogue: true, is_default: true },
  { id: 'burendag', name_nl: 'Burendag', name_en: "Neighbours' Day", rule_type: 'explicit_dates', explicit_dates: {}, active: true, in_catalogue: true, is_default: false },
  { id: 'xmas', name_nl: 'Kerst', name_en: 'Christmas', rule_type: 'fixed_date', rule_month: 12, rule_day: 25, active: true, in_catalogue: true },
  { id: 'easter', name_nl: 'Pasen', name_en: 'Easter', rule_type: 'easter_offset', rule_easter_offset: 0, active: true, in_catalogue: true },
  { id: 'mother', name_nl: 'Moederdag', name_en: "Mother's Day", rule_type: 'nth_weekday', rule_month: 5, rule_nth: 2, rule_weekday: 0, active: true, in_catalogue: true },
  { id: 'removed', name_nl: 'Oud', name_en: 'Old', rule_type: 'explicit_dates', explicit_dates: {}, active: false, in_catalogue: true },
  { id: 'hidden', name_nl: 'Verborgen', name_en: 'Hidden', rule_type: 'explicit_dates', explicit_dates: {}, active: true, in_catalogue: false },
  { id: 'merged', name_nl: 'Tweede dag', name_en: 'Second day', rule_type: 'explicit_dates', explicit_dates: {}, active: true, in_catalogue: true, merged_into: 'x' },
  { id: 'bad', name_nl: 'Chanoeka', name_en: 'Hanukkah', rule_type: 'explicit_dates', explicit_dates: { 2026: '4 december', 2027: '2027-12-24' }, active: true, in_catalogue: true },
];

test('before 1 September only the current year is checked', () => {
  const r = findMissingAnnualDates(ROWS, { now: new Date('2026-08-31T12:00:00Z') });
  assert.deepEqual(r.checked_years, [2026]);
  assert.equal(r.next_year_window, false);
  assert.deepEqual(r.items.map((x) => x.id), ['burendag', 'bad']);
  assert.deepEqual(r.items.find((x) => x.id === 'bad').missing_years, [2026], 'a malformed date counts as missing');
});

test('from 1 September (Amsterdam) next year is checked too; rule-based, removed, hidden and merged occasions are never listed', () => {
  // 31 Aug 22:30 UTC = 1 Sep 00:30 in Amsterdam
  const r = findMissingAnnualDates(ROWS, { now: new Date('2026-08-31T22:30:00Z') });
  assert.deepEqual(r.checked_years, [2026, 2027]);
  assert.equal(r.next_year_window, true);
  const byId = Object.fromEntries(r.items.map((x) => [x.id, x.missing_years]));
  assert.deepEqual(byId, { burendag: [2026, 2027], bad: [2026], eid: [2027] });
  assert.ok(!('diwali' in byId) && !('xmas' in byId) && !('easter' in byId) && !('mother' in byId));
  assert.ok(!('removed' in byId) && !('hidden' in byId) && !('merged' in byId));
  assert.deepEqual(r.items.find((x) => x.id === 'eid').set_years, [2026]);
});

test('today with the live catalogue shape (all of 2026 + 2027 entered) lists nothing; 2028 shows up from 1 September 2027', () => {
  const live = ROWS.filter((h) => h.id === 'diwali');
  assert.equal(findMissingAnnualDates(live, { now: new Date('2026-11-30T10:00:00Z') }).items.length, 0);
  assert.deepEqual(findMissingAnnualDates(live, { now: new Date('2027-09-01T08:00:00Z') }).items[0].missing_years, [2028]);
  assert.deepEqual(findMissingAnnualDates(live, { now: new Date('2028-01-01T00:30:00Z') }).items[0].missing_years, [2028], 'new year in Amsterdam');
});

test('helpers', () => {
  assert.deepEqual(amsterdamToday(new Date('2026-12-31T23:30:00Z')), { year: 2027, month: 1, day: 1 });
  assert.equal(needsYearlyDate({ rule_type: 'fixed_date', active: true }), false);
  assert.equal(needsYearlyDate({ rule_type: 'explicit_dates', active: true }), true);
});

test('admin service reads the holidays table', async () => {
  db.reset();
  db.seed('gift_calendar_holidays', ROWS);
  const r = await adminAnnualDateGaps({ now: new Date('2026-10-01T10:00:00Z') });
  assert.deepEqual(r.items.map((x) => x.id).sort(), ['bad', 'burendag', 'eid']);
});
