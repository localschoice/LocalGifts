/**
 * __tests__/a4.hours.test.js — A4 opening hours. Pure, no database.
 * Run: node --test __tests__/a4.hours.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePeriods, normalizeWeeklyHours, deriveLegacyOpeningHours, normalizeException, findExceptionConflict, resolveDayHours,
  isOpenAt, getOpeningStatus, expandExceptionsByDate, upcomingExceptions, isValidTimeZone, getWeeklyPeriods,
} from '../lib/openingHours.js';
import { getOpeningStatus as browserStatus } from '../../local-gifts/src/lib/openingStatus.js';

const closedAll = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };
const split = [{ open: '12:00', close: '15:00' }, { open: '17:00', close: '22:00' }];
const allDays = (periods) => Object.fromEntries(Object.keys(closedAll).map((d) => [d, periods]));
const utc = (s) => new Date(s);

// 2026-12-21 is a Monday.
const weekly = { ...closedAll, monday: split, tuesday: [{ open: '10:00', close: '17:00' }] };

test('A4-01 seven independent days, closed days stay closed', () => {
  const { weekly: saved, errors } = normalizeWeeklyHours(weekly);
  assert.equal(errors, null);
  assert.deepEqual(saved.monday, split);
  assert.deepEqual(saved.sunday, []);
  assert.equal(resolveDayHours({ weekly_hours: saved }, '2026-12-27').closed, true);
  assert.equal(resolveDayHours({ weekly_hours: saved }, '2026-12-22').periods[0].close, '17:00');
});

test('A4-02 period validation', () => {
  assert.equal(validatePeriods(split), null);
  assert.equal(validatePeriods([{ open: '15:00', close: '12:00' }]), null, 'overnight: ends 12:00 the next day');
  assert.equal(validatePeriods([{ open: '12:00', close: '12:00' }]), 'end_before_start');
  assert.equal(validatePeriods([{ open: '12:00', close: '15:00' }, { open: '14:00', close: '16:00' }]), 'periods_overlap');
  assert.equal(validatePeriods([{ open: '12:00', close: '15:00' }, { open: '15:00', close: '16:00' }]), null);
  assert.equal(validatePeriods([{ open: '25:00', close: '26:00' }]), 'invalid_time');
  assert.equal(validatePeriods([{ open: '9:00', close: '12:00' }]), 'invalid_time');
  assert.equal(validatePeriods('12:00-15:00'), 'invalid_periods');
  assert.deepEqual(normalizeWeeklyHours({ ...closedAll, friday: [{ open: '22:00', close: '02:00' }] }).weekly.friday, [{ open: '22:00', close: '02:00' }]);
  assert.deepEqual(normalizeWeeklyHours({ ...closedAll, monday: [...split].reverse() }).weekly.monday, split, 'periods come back in order');
});

test('legacy opening_hours keeps its shape for old readers', () => {
  const legacy = deriveLegacyOpeningHours(weekly);
  assert.deepEqual(legacy, { monday: '12:00-22:00', tuesday: '10:00-17:00' });
  assert.equal(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.test(legacy.monday), true);
});

test('a location not yet migrated keeps working from opening_hours', () => {
  const loc = { opening_hours: { monday: '09:00-18:00', tuesday: 'Closed' } };
  assert.deepEqual(getWeeklyPeriods(loc).monday, [{ open: '09:00', close: '18:00' }]);
  assert.deepEqual(getWeeklyPeriods(loc).tuesday, []);
  assert.equal(isOpenAt(loc, utc('2026-12-21T10:00:00Z')), true);
  assert.equal(isOpenAt(loc, utc('2026-12-22T10:00:00Z')), false);
  const allDay = { opening_hours: { monday: '00:00-23:59' } };
  assert.equal(isOpenAt(allDay, utc('2026-12-21T22:59:30Z')), true, 'last minute of the day is still open');
});

test('A4-16 precedence: single date > date range > weekly', () => {
  const special_dates = [
    { id: 'r', date: '2026-12-21', end_date: '2026-12-27', closed: true },
    { id: 's', date: '2026-12-23', end_date: null, closed: false, periods: [{ open: '11:00', close: '13:00' }] },
  ];
  const loc = { weekly_hours: weekly, special_dates };
  assert.equal(resolveDayHours(loc, '2026-12-20').source, 'weekly');
  assert.equal(resolveDayHours(loc, '2026-12-21').source, 'range');
  assert.equal(resolveDayHours(loc, '2026-12-21').closed, true);
  assert.equal(resolveDayHours(loc, '2026-12-23').source, 'single');
  assert.deepEqual(resolveDayHours(loc, '2026-12-23').periods, [{ open: '11:00', close: '13:00' }]);
  assert.equal(resolveDayHours(loc, '2026-12-27').source, 'range', 'inclusive last day');
  assert.equal(resolveDayHours(loc, '2026-12-28').source, 'weekly', 'day after the range');
});

test('A4-17 a single date can reopen a closed range, and close an open range', () => {
  const reopen = { weekly_hours: weekly, special_dates: [{ date: '2026-12-21', end_date: '2026-12-27', closed: true }, { date: '2026-12-24', closed: false, open_time: '10:00:00', close_time: '12:00:00' }] };
  assert.equal(isOpenAt(reopen, utc('2026-12-24T10:00:00Z')), true);
  assert.equal(isOpenAt(reopen, utc('2026-12-25T10:00:00Z')), false);
  const close = { weekly_hours: weekly, special_dates: [{ date: '2026-12-21', end_date: '2026-12-27', closed: false, periods: [{ open: '08:00', close: '20:00' }] }, { date: '2026-12-24', closed: true }] };
  assert.equal(isOpenAt(close, utc('2026-12-23T10:00:00Z')), true);
  assert.equal(isOpenAt(close, utc('2026-12-24T10:00:00Z')), false, 'no global closed-first or open-first rule');
});

test('deleting an exception falls back to the next rule', () => {
  const single = { id: 's', date: '2026-12-22', closed: true };
  const range = { id: 'r', date: '2026-12-21', end_date: '2026-12-23', closed: false, periods: [{ open: '08:00', close: '09:00' }] };
  assert.equal(resolveDayHours({ weekly_hours: weekly, special_dates: [single, range] }, '2026-12-22').source, 'single');
  assert.equal(resolveDayHours({ weekly_hours: weekly, special_dates: [range] }, '2026-12-22').source, 'range');
  assert.equal(resolveDayHours({ weekly_hours: weekly, special_dates: [] }, '2026-12-22').source, 'weekly');
});

test('A4-17 exception validation and normalisation', () => {
  assert.equal(normalizeException({ date: 'nope' }).errors.date, 'invalid_date');
  assert.equal(normalizeException({ date: '2026-02-30' }).errors.date, 'invalid_date');
  assert.equal(normalizeException({ date: '2026-12-05', end_date: '2026-12-01' }).errors.end_date, 'end_before_start');
  assert.equal(normalizeException({ date: '2026-01-01', end_date: '2028-01-01' }).errors.end_date, 'range_too_long');
  assert.equal(normalizeException({ date: '2026-12-05', closed: false }).errors.periods, 'periods_required');
  assert.equal(normalizeException({ date: '2026-12-05', closed: false, periods: [{ open: '18:00', close: '18:00' }] }).errors.periods, 'end_before_start');
  assert.equal(normalizeException({ date: '2026-12-31', closed: false, periods: [{ open: '18:00', close: '02:00' }] }).errors, null, 'overnight exception (New Year)');
  assert.equal(normalizeException({ date: '2026-12-05', end_date: '2026-12-05' }).row.end_date, null, 'one-day range is a single date');
  const adjusted = normalizeException({ date: '2026-12-05', closed: false, periods: [{ open: '17:00', close: '22:00' }, { open: '12:00', close: '15:00' }], note: ' Kerst ' }).row;
  assert.equal(adjusted.open_time, '12:00');
  assert.equal(adjusted.close_time, '22:00');
  assert.equal(adjusted.note, 'Kerst');
  assert.equal(normalizeException({ date: '2026-12-05', closed: false, open_time: '10:00', close_time: '12:00' }).row.periods[0].open, '10:00', 'older client payload');
  assert.equal(normalizeException({ date: '2026-12-05' }).row.closed, true);
});

test('A4-17 overlap rules', () => {
  const existing = [
    { id: 'a', date: '2026-12-25' },
    { id: 'b', date: '2026-12-20', end_date: '2026-12-31' },
  ];
  assert.equal(findExceptionConflict(existing, { date: '2026-12-25' })?.id, 'a', 'duplicate single date');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-26' }), null, 'single inside a range is allowed');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-31', end_date: '2027-01-03' })?.id, 'b', 'shared last day');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-10', end_date: '2026-12-20' })?.id, 'b', 'shared first day');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-22', end_date: '2026-12-23' })?.id, 'b', 'inside');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-01', end_date: '2027-02-01' })?.id, 'b', 'around');
  assert.equal(findExceptionConflict(existing, { date: '2027-01-01', end_date: '2027-01-03' }), null, 'adjacent');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-25' }, { ignoreId: 'a' }), null, 'editing itself');
  assert.equal(findExceptionConflict(existing, { date: '2026-12-21', end_date: '2026-12-30' }, { ignoreId: 'b' }), null, 'editing a range');
});

test('A4-18 Open now across both daylight saving changes (Europe/Amsterdam)', () => {
  const loc = { timezone: 'Europe/Amsterdam', weekly_hours: allDays([{ open: '10:00', close: '11:00' }]) };
  // The day before and the day of the spring change (29 Mar 2026): UTC+1 then UTC+2.
  assert.equal(isOpenAt(loc, utc('2026-03-28T09:30:00Z')), true);
  assert.equal(isOpenAt(loc, utc('2026-03-29T08:30:00Z')), true);
  assert.equal(isOpenAt(loc, utc('2026-03-29T09:30:00Z')), false, 'an hour later is 11:30 local');
  // Autumn change (25 Oct 2026): UTC+2 then UTC+1.
  assert.equal(isOpenAt(loc, utc('2026-10-24T08:30:00Z')), true);
  assert.equal(isOpenAt(loc, utc('2026-10-25T09:30:00Z')), true);
  assert.equal(isOpenAt(loc, utc('2026-10-25T08:30:00Z')), false, '09:30 local');
});

test('A4-18 the location timezone decides, including which local date it is', () => {
  const ny = { timezone: 'America/New_York', weekly_hours: { ...closedAll, monday: [{ open: '21:00', close: '23:00' }] } };
  // Tuesday 02:30 in Amsterdam, still Monday 21:30 in New York.
  assert.equal(isOpenAt(ny, utc('2026-12-22T02:30:00Z')), true);
  assert.equal(isOpenAt({ ...ny, timezone: 'Europe/Amsterdam' }, utc('2026-12-22T02:30:00Z')), false);
  const nyException = { ...ny, special_dates: [{ date: '2026-12-21', closed: true }] };
  assert.equal(isOpenAt(nyException, utc('2026-12-22T02:30:00Z')), false, 'exception date is the local date');
  assert.equal(isValidTimeZone('Europe/Amsterdam'), true);
  assert.equal(isValidTimeZone('Mars/Base'), false);
  assert.equal(isOpenAt({ timezone: 'Mars/Base', weekly_hours: allDays([{ open: '10:00', close: '11:00' }]) }, utc('2026-12-21T09:30:00Z')), true, 'bad zone falls back');
});

test('A4-18 split shifts and closing boundary', () => {
  const loc = { weekly_hours: weekly };
  const at = (hhmmUtc) => utc(`2026-12-21T${hhmmUtc}:00Z`); // Amsterdam is UTC+1 here
  assert.equal(isOpenAt(loc, at('11:30')), true);
  assert.equal(isOpenAt(loc, at('14:00')), false, 'closes at 15:00 sharp');
  assert.equal(isOpenAt(loc, at('15:30')), false, 'lunch gap');
  assert.equal(isOpenAt(loc, at('16:00')), true);
  assert.deepEqual(getOpeningStatus(loc, at('11:30')), { status: 'open', closesAt: '15:00' });
  assert.deepEqual(getOpeningStatus(loc, at('15:30')), { status: 'soon', hours: 0, minutes: 30 });
});

test('status looks past a closure and never names a far-off weekday', () => {
  const special_dates = [{ date: '2026-12-21', end_date: '2027-01-20', closed: true }];
  const status = getOpeningStatus({ weekly_hours: allDays([{ open: '10:00', close: '11:00' }]), special_dates }, utc('2026-12-22T09:00:00Z'));
  assert.equal(status.status, 'closed');
  assert.equal(status.day, null);
  assert.equal(status.date, '2027-01-21');
});

test('Locals Choice exact-date lookup keeps working for ranges', () => {
  const rows = [
    { id: 'r', date: '2026-12-20', end_date: '2026-12-23', closed: true, note: 'Vakantie' },
    { id: 's', date: '2026-12-22', closed: false, open_time: '10:00', close_time: '12:00' },
    { id: 'old', date: '2026-11-01', closed: true },
  ];
  const out = expandExceptionsByDate(rows, '2026-12-21');
  assert.deepEqual(out.map((e) => e.date), ['2026-12-21', '2026-12-22', '2026-12-23']);
  assert.equal(out.find((e) => e.date === '2026-12-22').id, 's', 'single date wins');
  assert.equal(out[0].end_date, null);
  assert.deepEqual(upcomingExceptions(rows, '2026-12-21').map((e) => e.id), ['r', 's'], 'running range stays listed');
});

test('browser copy gives the same answer as the backend', () => {
  const locations = [
    { timezone: 'Europe/Amsterdam', weekly_hours: weekly, special_dates: [] },
    { timezone: 'Europe/Amsterdam', weekly_hours: weekly, special_dates: [{ date: '2026-12-21', end_date: '2026-12-22', closed: true }, { date: '2026-12-22', closed: false, periods: [{ open: '09:00', close: '10:00' }] }] },
    { timezone: 'America/New_York', weekly_hours: allDays(split), special_dates: [] },
    { timezone: 'Europe/Amsterdam', opening_hours: { monday: '09:00-18:00', friday: '00:00-23:59' }, special_dates: [] },
    { timezone: 'Europe/Amsterdam', weekly_hours: closedAll, special_dates: [] },
    { timezone: 'Europe/Amsterdam', weekly_hours: { ...closedAll, saturday: [{ open: '12:00', close: '15:00' }, { open: '18:00', close: '02:00' }], sunday: [{ open: '22:00', close: '01:00' }] }, special_dates: [] },
  ];
  let compared = 0;
  for (const location of locations) {
    for (let hour = 0; hour < 24 * 9; hour += 1) {
      const moment = new Date(Date.UTC(2026, 11, 20, hour, 7));
      assert.deepEqual(browserStatus(location, moment), getOpeningStatus(location, moment), `${location.timezone} ${moment.toISOString()}`);
      compared += 1;
    }
  }
  assert.ok(compared > 1000);
});

test('overnight hours (Store Page V3.2 mockup 15): last period may end after midnight', () => {
  // only the last period of a day, and never into the next day's first opening
  assert.equal(validatePeriods([{ open: '22:00', close: '02:00' }, { open: '23:00', close: '23:30' }]), 'periods_overlap');
  assert.equal(validatePeriods([{ open: '12:00', close: '15:00' }, { open: '18:00', close: '02:00' }]), null);
  assert.equal(normalizeWeeklyHours({ ...closedAll, friday: [{ open: '22:00', close: '02:00' }], saturday: [{ open: '01:00', close: '05:00' }] }).errors.friday, 'overlaps_next_day');
  assert.equal(normalizeWeeklyHours({ ...closedAll, sunday: [{ open: '22:00', close: '09:30' }], monday: [{ open: '09:00', close: '17:00' }] }).errors.sunday, 'overlaps_next_day', 'Sunday runs into Monday');
  assert.equal(normalizeWeeklyHours({ ...closedAll, friday: [{ open: '22:00', close: '02:00' }], saturday: [{ open: '02:00', close: '05:00' }] }).errors, null, 'touching is fine');

  // Friday 18 Dec 2026 18:00-02:00, Amsterdam (UTC+1 in winter)
  const loc = { timezone: 'Europe/Amsterdam', weekly_hours: { ...closedAll, friday: [{ open: '18:00', close: '02:00' }] }, special_dates: [] };
  const at = (iso) => new Date(iso);
  assert.equal(isOpenAt(loc, at('2026-12-18T16:30:00Z')), false, 'Fri 17:30 closed');
  assert.deepEqual(getOpeningStatus(loc, at('2026-12-18T22:00:00Z')), { status: 'open', closesAt: '02:00' }, 'Fri 23:00 open');
  assert.deepEqual(getOpeningStatus(loc, at('2026-12-19T00:30:00Z')), { status: 'open', closesAt: '02:00' }, 'Sat 01:30 still open from Friday');
  assert.equal(isOpenAt(loc, at('2026-12-19T01:00:00Z')), false, 'Sat 02:00 closed sharp');
  assert.equal(isOpenAt(loc, at('2026-12-19T03:00:00Z')), false, 'Sat 04:00 closed');
  // a Friday closure removes the after-midnight hours too
  const closedFriday = { ...loc, special_dates: [{ date: '2026-12-18', closed: true }] };
  assert.equal(isOpenAt(closedFriday, at('2026-12-19T00:30:00Z')), false);
  // same answer in the browser copy
  for (const iso of ['2026-12-18T22:00:00Z', '2026-12-19T00:30:00Z', '2026-12-19T01:00:00Z']) {
    assert.deepEqual(browserStatus(loc, at(iso)), getOpeningStatus(loc, at(iso)), iso);
  }
});
