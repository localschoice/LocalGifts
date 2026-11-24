/**
 * lib/calendarDates.js
 *
 * LocalGifts 1.0 brief, section 9 (Personal Gift Calendar): "Use correct date and time-zone logic, including recurring annual occasions,
 * February 29, and daylight saving time." Pure functions, no DB.
 *
 * All calendar dates are whole days kept as UTC-midnight Date objects. A whole-day count between two of them is exact however the clocks
 * change (a daylight-saving day is 23 or 25 hours long in local time, but always exactly one step between UTC midnights). What does depend on
 * the time zone is "which day is it TODAY": that is the customer's local day (Europe/Amsterdam), not the server's UTC day.
 */
export const CALENDAR_TIMEZONE = 'Europe/Amsterdam';
const DAY_MS = 24 * 60 * 60 * 1000;

export const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Today's calendar date in `timeZone`, as a UTC-midnight Date. (At 23:30 UTC on 24 Oct it is already the 25th in Amsterdam.) */
export function todayInTimeZone(timeZone = CALENDAR_TIMEZONE, now = new Date()) {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); // YYYY-MM-DD
  return new Date(`${iso}T00:00:00.000Z`);
}

/** The date a yearly (month, day) falls on in `year`. A 29 February occasion is celebrated on 28 February in a non-leap year. */
export function occurrenceInYear(month, day, year) {
  const d = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
  return new Date(Date.UTC(year, month - 1, d));
}

const parseDate = (iso) => new Date(`${iso}T00:00:00.000Z`);

/**
 * Every occurrence of a personal date inside [rangeStart, rangeEnd] (inclusive).
 * `yearly` repeats every year FROM the year of the date itself onward (a birthday entered as 1990-05-10 occurs every 10 May; a date entered as a
 * future 2027-03-01 does not occur in 2026). `once` occurs on that one date only.
 */
export function personalOccurrencesInRange({ occasion_date, recurrence = 'yearly' }, rangeStart, rangeEnd) {
  const base = parseDate(occasion_date);
  if (recurrence === 'once') return base >= rangeStart && base <= rangeEnd ? [base] : [];
  const month = base.getUTCMonth() + 1;
  const day = base.getUTCDate();
  const out = [];
  for (let year = Math.max(rangeStart.getUTCFullYear(), base.getUTCFullYear()); year <= rangeEnd.getUTCFullYear(); year++) {
    const occurrence = occurrenceInYear(month, day, year);
    if (occurrence >= rangeStart && occurrence <= rangeEnd && occurrence >= base) out.push(occurrence);
  }
  return out;
}

/** The next occurrence on or after `from`, or null when a one-time date is already in the past. */
export function nextPersonalOccurrence({ occasion_date, recurrence = 'yearly' }, from) {
  const base = parseDate(occasion_date);
  if (recurrence === 'once') return base >= from ? base : null;
  const month = base.getUTCMonth() + 1;
  const day = base.getUTCDate();
  for (let year = Math.max(from.getUTCFullYear(), base.getUTCFullYear()); year <= from.getUTCFullYear() + 1; year++) {
    const occurrence = occurrenceInYear(month, day, year);
    if (occurrence >= from && occurrence >= base) return occurrence;
  }
  return null;
}

/** Whole days from `from` to `to` (both UTC-midnight dates). */
export const daysUntil = (from, to) => Math.round((to.getTime() - from.getTime()) / DAY_MS);

/** Reminder lead times in days (the customer's setting, or an occasion's own). */
export const REMINDER_TIMING_DAYS = { '1_month': 30, '2_weeks': 14, '1_week': 7, '3_days': 3, same_day: 0 };
export const DEFAULT_REMINDER_TIMING = '1_week';
