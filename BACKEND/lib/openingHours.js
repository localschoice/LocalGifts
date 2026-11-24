/**
 * lib/openingHours.js
 *
 * A4: the one place that decides a location's hours. Pure, no database. For any local date:
 *   single-date exception > date-range exception > weekly hours.
 * Closed or adjusted is read from the winning rule only, never from a global "closed first" rule.
 *
 * Inputs (a location row, or part of one):
 *   weekly_hours   { monday: [{ open, close }], ... }  - the source of truth once saved (empty list = Closed)
 *   opening_hours  { monday: 'HH:MM-HH:MM', ... }      - legacy; used only while weekly_hours is NULL
 *   special_dates  rows of location_special_dates (date, end_date, closed, open_time, close_time, periods, note)
 *   timezone       IANA zone; defaults to Europe/Amsterdam
 *
 * Overnight hours (points 1-4, Store Page V3.2 mockup 15, 10 Nov): a day's LAST period may end after midnight, written as close < open
 * (e.g. 22:00-02:00). It counts as open from `open` on its own date until `close` on the next date, and may not overlap that next date's
 * first period. close == open stays invalid. Locals Choice's legacy single-range reader sees "22:00-02:00" and treats it as before.
 *
 * `local-gifts/src/lib/openingStatus.js` carries the browser copy of the status logic so the badge can update each minute without a
 * refetch; __tests__/a4.hours.test.js runs both over the same cases.
 */

export const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const DEFAULT_TIMEZONE = 'Europe/Amsterdam';
export const MAX_EXCEPTION_RANGE_DAYS = 366;
export const MAX_PERIODS_PER_DAY = 6;
export const MAX_EXCEPTION_NOTE_LENGTH = 200;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const END_OF_DAY = '23:59'; // the legacy "all day" value ends here, so this last minute counts as open

export function isValidTimeZone(zone) {
  if (typeof zone !== 'string' || !zone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const padTime = (value) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
};

function parseLegacyRange(range) {
  if (typeof range !== 'string') return [];
  const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(range.trim());
  return m ? [{ open: padTime(m[1]), close: padTime(m[2]) }] : [];
}

/** { monday: [{ open, close }], ... } for all seven days, from whichever column applies. */
export function getWeeklyPeriods(location) {
  const weekly = location?.weekly_hours;
  const out = {};
  for (const day of DAY_KEYS) {
    out[day] = weekly && typeof weekly === 'object'
      ? (Array.isArray(weekly[day]) ? weekly[day].map((p) => ({ open: padTime(p.open), close: padTime(p.close) })) : [])
      : parseLegacyRange(location?.opening_hours?.[day]);
  }
  return out;
}

/** Checks one list of intervals. Returns an error code, or null when valid. */
export function validatePeriods(periods) {
  if (!Array.isArray(periods)) return 'invalid_periods';
  if (periods.length > MAX_PERIODS_PER_DAY) return 'too_many_periods';
  for (const p of periods) {
    if (!p || !TIME.test(p.open ?? '') || !TIME.test(p.close ?? '')) return 'invalid_time';
    if (p.open === p.close) return 'end_before_start';
  }
  const sorted = [...periods].sort((a, b) => a.open.localeCompare(b.open));
  // Only the last period of the day may run past midnight; an overnight period anywhere else overlaps the ones after it.
  for (let i = 0; i < sorted.length - 1; i += 1) {
    if (isOvernight(sorted[i])) return 'periods_overlap';
  }
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].open < sorted[i - 1].close) return 'periods_overlap';
  }
  return null;
}

/** A period that ends after midnight, on the next date (close earlier than open). */
export const isOvernight = (period) => !!period && period.close < period.open;

const sortPeriods = (periods) => [...periods].sort((a, b) => a.open.localeCompare(b.open)).map(({ open, close }) => ({ open, close }));

/** Validates all seven days. @returns {{ weekly: object|null, errors: object|null }} */
export function normalizeWeeklyHours(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { weekly: null, errors: { weekly_hours: 'invalid_periods' } };
  const errors = {};
  const weekly = {};
  for (const day of DAY_KEYS) {
    const periods = input[day] ?? [];
    const error = validatePeriods(periods);
    if (error) errors[day] = error;
    else weekly[day] = sortPeriods(periods);
  }
  // An overnight end may not run into the next day's first opening (Sunday runs into Monday).
  DAY_KEYS.forEach((day, i) => {
    if (errors[day]) return;
    const last = weekly[day].at(-1);
    const next = weekly[DAY_KEYS[(i + 1) % 7]];
    if (isOvernight(last) && next?.[0] && next[0].open < last.close) errors[day] = 'overlaps_next_day';
  });
  return Object.keys(errors).length ? { weekly: null, errors } : { weekly, errors: null };
}

/** What `opening_hours` holds for readers that only understand one range per day: first open - last close; closed days omitted. */
export function deriveLegacyOpeningHours(weekly) {
  const out = {};
  for (const day of DAY_KEYS) {
    const periods = weekly?.[day] ?? [];
    if (periods.length) out[day] = `${periods[0].open}-${periods[periods.length - 1].close}`;
  }
  return out;
}

function parseDate(value) {
  if (typeof value !== 'string' || !DATE.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? d : null;
}

const addDaysToDate = (dateStr, days) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

const weekdayOf = (dateStr) => DAY_KEYS[(new Date(`${dateStr}T00:00:00Z`).getUTCDay() + 6) % 7];

/**
 * Validates an exception and returns the row to store (legacy open_time/close_time filled for old readers).
 * Accepts `periods`, or the older open_time/close_time pair.
 * @returns {{ row: object|null, errors: object|null }}
 */
export function normalizeException(input) {
  const errors = {};
  const date = input?.date;
  if (!parseDate(date)) errors.date = 'invalid_date';

  let endDate = input?.end_date || null;
  if (endDate === date) endDate = null;
  if (endDate !== null) {
    if (!parseDate(endDate)) errors.end_date = 'invalid_date';
    else if (!errors.date) {
      if (endDate < date) errors.end_date = 'end_before_start';
      else if ((Date.parse(endDate) - Date.parse(date)) / 86400000 > MAX_EXCEPTION_RANGE_DAYS) errors.end_date = 'range_too_long';
    }
  }

  const closed = input?.closed === undefined ? true : input.closed === true;
  let periods = [];
  if (!closed) {
    periods = Array.isArray(input?.periods) && input.periods.length
      ? input.periods
      : (input?.open_time && input?.close_time ? [{ open: padTime(input.open_time), close: padTime(input.close_time) }] : []);
    if (periods.length === 0) errors.periods = 'periods_required';
    else {
      const error = validatePeriods(periods);
      if (error) errors.periods = error;
    }
  }

  const note = typeof input?.note === 'string' ? input.note.trim() : '';
  if (note.length > MAX_EXCEPTION_NOTE_LENGTH) errors.note = 'note_too_long';

  if (Object.keys(errors).length) return { row: null, errors };
  const sorted = sortPeriods(periods);
  return {
    row: {
      date,
      end_date: endDate,
      closed,
      periods: closed ? null : sorted,
      open_time: closed ? null : sorted[0].open,
      close_time: closed ? null : sorted[sorted.length - 1].close,
      note: note || null,
    },
    errors: null,
  };
}

const isRange = (e) => !!e.end_date && e.end_date !== e.date;

/**
 * The existing exception that blocks `candidate`, or null. Two single dates may not share a date and two ranges may not overlap. A single
 * date inside a range is allowed: that is how one day reopens during a closure.
 */
export function findExceptionConflict(existing, candidate, { ignoreId } = {}) {
  for (const e of existing ?? []) {
    if (ignoreId && e.id === ignoreId) continue;
    if (isRange(candidate) !== isRange(e)) continue;
    if (!isRange(candidate)) {
      if (e.date === candidate.date) return e;
    } else if (candidate.date <= e.end_date && e.date <= candidate.end_date) {
      return e;
    }
  }
  return null;
}

function exceptionPeriods(e) {
  if (e.closed) return [];
  if (Array.isArray(e.periods) && e.periods.length) return e.periods.map((p) => ({ open: padTime(p.open), close: padTime(p.close) }));
  if (e.open_time && e.close_time) return [{ open: padTime(e.open_time), close: padTime(e.close_time) }];
  return [];
}

/**
 * The hours in force on one local date.
 * @returns {{ source: 'single'|'range'|'weekly', closed: boolean, periods: {open,close}[], exception: object|null }}
 */
export function resolveDayHours(location, dateStr) {
  const list = location?.special_dates ?? [];
  const single = list.find((e) => !isRange(e) && e.date === dateStr);
  const range = single ? null : list.find((e) => isRange(e) && e.date <= dateStr && dateStr <= e.end_date);
  const winner = single ?? range;
  if (winner) {
    const periods = exceptionPeriods(winner);
    return { source: single ? 'single' : 'range', closed: periods.length === 0, periods, exception: winner };
  }
  const periods = getWeeklyPeriods(location)[weekdayOf(dateStr)];
  return { source: 'weekly', closed: periods.length === 0, periods, exception: null };
}

/** The wall-clock date and time at a location right now. Intl handles daylight saving. */
export function getLocalNow(timeZone, now = new Date()) {
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Half-open, so a business closing at 15:00 is closed at 15:00 sharp. An overnight period covers its own date from `open` to midnight. */
export const periodCovers = (period, time) => (isOvernight(period)
  ? time >= period.open
  : time >= period.open && (time < period.close || (period.close === END_OF_DAY && time === END_OF_DAY)));

/** The period in force at a local date + time: one of that date's own, or the previous date's overnight period still running. */
export function currentPeriod(location, date, time) {
  const own = resolveDayHours(location, date).periods.find((p) => periodCovers(p, time));
  if (own) return own;
  const lastYesterday = resolveDayHours(location, addDaysToDate(date, -1)).periods.at(-1);
  return isOvernight(lastYesterday) && time < lastYesterday.close ? lastYesterday : null;
}

export function isOpenAt(location, now = new Date()) {
  const local = getLocalNow(location?.timezone, now);
  return !!currentPeriod(location, local.date, local.time);
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Status for the Store Page badge:
 *   { status: 'open', closesAt } | { status: 'soon', hours, minutes } | { status: 'closed', day, date }
 * `day` is the weekday of the next opening when it is within a week, otherwise null (plain "Closed", never a misleading weekday).
 */
export function getOpeningStatus(location, now = new Date()) {
  const { date, time } = getLocalNow(location?.timezone, now);
  const current = currentPeriod(location, date, time);
  if (current) return { status: 'open', closesAt: current.close };

  const nowMinutes = toMinutes(time);
  for (let offset = 0; offset <= 60; offset += 1) {
    const dateStr = addDaysToDate(date, offset);
    const next = resolveDayHours(location, dateStr).periods.find((p) => offset > 0 || p.open > time);
    if (!next) continue;
    const diff = offset * 1440 + toMinutes(next.open) - nowMinutes;
    if (diff <= 1440) return { status: 'soon', hours: Math.floor(diff / 60), minutes: diff % 60 };
    return { status: 'closed', day: offset <= 7 ? weekdayOf(dateStr) : null, date: dateStr };
  }
  return { status: 'closed', day: null, date: null };
}

/**
 * Locals Choice looks exceptions up by exact date (`special_dates.find(d => d.date === today)`) and knows nothing of ranges. Spreading a
 * range into one entry per day, with single dates winning, keeps that lookup correct without a change on its side. Past days are dropped.
 */
export function expandExceptionsByDate(rows, fromDate, horizonDays = 120) {
  const lastDate = addDaysToDate(fromDate, horizonDays);
  const byDate = new Map();
  for (const e of rows ?? []) {
    if (!isRange(e)) continue;
    let d = e.date < fromDate ? fromDate : e.date;
    const end = e.end_date < lastDate ? e.end_date : lastDate;
    for (; d <= end; d = addDaysToDate(d, 1)) byDate.set(d, { ...e, date: d, end_date: null });
  }
  for (const e of rows ?? []) {
    if (!isRange(e) && e.date >= fromDate) byDate.set(e.date, e);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Exceptions still relevant to a visitor: everything that ends today or later, in date order. */
export function upcomingExceptions(rows, fromDate) {
  return (rows ?? [])
    .filter((e) => (e.end_date ?? e.date) >= fromDate)
    .sort((a, b) => a.date.localeCompare(b.date));
}
