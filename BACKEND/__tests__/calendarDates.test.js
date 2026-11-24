/**
 * LocalGifts 1.0 section 9 - calendar date logic: yearly vs one-time, February 29, daylight saving, the customer's local "today".
 * Run: node --test __tests__/calendarDates.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { todayInTimeZone, occurrenceInYear, personalOccurrencesInRange, nextPersonalOccurrence, daysUntil, isLeapYear } from '../lib/calendarDates.js';

const D = (iso) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d) => d?.toISOString().slice(0, 10) ?? null;

test('leap years', () => {
  assert.deepEqual([2024, 2025, 2028, 1900, 2000].map(isLeapYear), [true, false, true, false, true]);
});

test('29 February is celebrated on 28 February in a non-leap year, and on the 29th in a leap year', () => {
  assert.equal(iso(occurrenceInYear(2, 29, 2027)), '2027-02-28');
  assert.equal(iso(occurrenceInYear(2, 29, 2028)), '2028-02-29');
  assert.equal(iso(occurrenceInYear(2, 28, 2027)), '2027-02-28');
});

test('a yearly 29 February birthday occurs once a year, never skipping a non-leap year or landing on 1 March', () => {
  const lisa = { occasion_date: '2000-02-29', recurrence: 'yearly' };
  const all = personalOccurrencesInRange(lisa, D('2026-01-01'), D('2029-12-31')).map(iso);
  assert.deepEqual(all, ['2026-02-28', '2027-02-28', '2028-02-29', '2029-02-28']);
  assert.equal(iso(nextPersonalOccurrence(lisa, D('2026-03-01'))), '2027-02-28');
});

test('a yearly date repeats from its own year onward, not before it', () => {
  const future = { occasion_date: '2027-03-01', recurrence: 'yearly' };
  assert.deepEqual(personalOccurrencesInRange(future, D('2026-01-01'), D('2026-12-31')), []);
  assert.deepEqual(personalOccurrencesInRange(future, D('2027-01-01'), D('2028-12-31')).map(iso), ['2027-03-01', '2028-03-01']);
});

test('a birth-year date repeats every year after it (today on the day counts)', () => {
  const mum = { occasion_date: '1960-10-22', recurrence: 'yearly' };
  assert.equal(iso(nextPersonalOccurrence(mum, D('2026-10-22'))), '2026-10-22');
  assert.equal(iso(nextPersonalOccurrence(mum, D('2026-10-23'))), '2027-10-22');
});

test('a one-time date occurs once and is gone afterwards', () => {
  const once = { occasion_date: '2026-12-05', recurrence: 'once' };
  assert.deepEqual(personalOccurrencesInRange(once, D('2026-12-01'), D('2026-12-31')).map(iso), ['2026-12-05']);
  assert.deepEqual(personalOccurrencesInRange(once, D('2027-12-01'), D('2027-12-31')), []);
  assert.equal(iso(nextPersonalOccurrence(once, D('2026-12-05'))), '2026-12-05');
  assert.equal(nextPersonalOccurrence(once, D('2026-12-06')), null);
});

test('"today" is the customer\'s local Amsterdam day, not the server\'s UTC day', () => {
  // 23:30 UTC on 24 Oct 2026 is already 25 Oct in Amsterdam (summer time, UTC+2) - and 25 Oct is the day summer time ends.
  assert.equal(iso(todayInTimeZone('Europe/Amsterdam', new Date('2026-10-24T23:30:00Z'))), '2026-10-25');
  assert.equal(iso(todayInTimeZone('UTC', new Date('2026-10-24T23:30:00Z'))), '2026-10-24');
  // winter time (UTC+1): 23:30 UTC on 15 Jan is 00:30 on the 16th
  assert.equal(iso(todayInTimeZone('Europe/Amsterdam', new Date('2026-01-15T23:30:00Z'))), '2026-01-16');
});

test('day counts are exact across both daylight-saving changes (23h and 25h local days)', () => {
  assert.equal(daysUntil(D('2026-03-28'), D('2026-03-30')), 2); // spring forward 29 March
  assert.equal(daysUntil(D('2026-10-24'), D('2026-10-26')), 2); // fall back 25 October
  assert.equal(daysUntil(D('2026-10-25'), D('2026-11-01')), 7);
});

test('a reminder 7 days before 1 November fires on the 25th even though that is the clock-change day', () => {
  const today = todayInTimeZone('Europe/Amsterdam', new Date('2026-10-25T07:00:00Z'));
  const occ = nextPersonalOccurrence({ occasion_date: '1990-11-01', recurrence: 'yearly' }, today);
  assert.equal(daysUntil(today, occ), 7);
});
