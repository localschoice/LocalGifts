/**
 * lib/holidayRules.js
 *
 * Review-doc item 7 ("Gift Calendar") — computes a `gift_calendar_holidays`
 * row's real occurrence date for a given year, from its stored RULE (not a
 * stored per-year date, so holidays never need re-seeding annually). Pure
 * functions, no DB access.
 */

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) — the standard,
 * widely-verified method for computing Western Easter Sunday. Used as the
 * anchor for every `easter_offset` holiday (Good Friday, Easter Monday,
 * Easter Sunday itself).
 * @param {number} year
 * @returns {Date} Easter Sunday, UTC midnight
 */
export function computeEasterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * The nth occurrence of a given weekday in a month (e.g. "2nd Sunday of
 * May" for Dutch/US Mother's Day). Returns null if the month doesn't have
 * an nth occurrence (e.g. a rare 5th Monday) rather than throwing — the
 * caller treats that year as having no occurrence.
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} weekday - 0=Sunday .. 6=Saturday
 * @param {number} nth - 1-5
 */
export function computeNthWeekday(year, month, weekday, nth) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const firstWeekday = first.getUTCDay();
  const offset = (weekday - firstWeekday + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Computes a holiday row's real occurrence date for `year`, or null if this
 * holiday has no occurrence that year (an unseeded `explicit_dates` year, or
 * a rare out-of-range `nth_weekday`).
 * @param {object} holiday - a gift_calendar_holidays row
 * @param {number} year
 * @returns {Date|null} UTC midnight
 */
export function computeHolidayOccurrence(holiday, year) {
  switch (holiday.rule_type) {
    case 'fixed_date':
      return applyWeekendShift(new Date(Date.UTC(year, holiday.rule_month - 1, holiday.rule_day)), holiday.weekend_shift);
    case 'nth_weekday':
      return computeNthWeekday(year, holiday.rule_month, holiday.rule_weekday, holiday.rule_nth);
    case 'easter_offset': {
      const easter = computeEasterSunday(year);
      const result = new Date(easter);
      result.setUTCDate(result.getUTCDate() + holiday.rule_easter_offset);
      return result;
    }
    case 'explicit_dates': {
      const iso = holiday.explicit_dates?.[String(year)];
      return iso ? new Date(`${iso}T00:00:00.000Z`) : null;
    }
    default:
      return null;
  }
}

/**
 * Migration 243: a fixed date that moves off the weekend. `sunday_to_saturday` (Koningsdag: 27 April, the 26th when the 27th is a Sunday);
 * `nearest_weekday` (Dag van de Schoonmaker: Saturday -> Friday, Sunday -> Monday). Anything else leaves the date as it is.
 */
export function applyWeekendShift(date, shift) {
  const day = date.getUTCDay();
  const move = (n) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + n));
  if (shift === 'sunday_to_saturday' && day === 0) return move(-1);
  if (shift === 'nearest_weekday' && day === 6) return move(-1);
  if (shift === 'nearest_weekday' && day === 0) return move(1);
  return date;
}

/** Number of local calendar days one occurrence spans (migration 243 `duration_days`; Pasen = 2, Chanoeka = 9). Always at least 1. */
export const holidayDurationDays = (holiday) => Math.max(1, Number(holiday?.duration_days) || 1);

/**
 * One occurrence of a holiday as an inclusive span: { start, end } (UTC-midnight dates), or null when it has no occurrence that year. A multi-day
 * holiday is ONE occurrence, identified by the year it starts in (Chanoeka 2027 = 24 Dec 2027 - 1 Jan 2028).
 */
export function computeHolidaySpan(holiday, year) {
  const start = computeHolidayOccurrence(holiday, year);
  if (!start) return null;
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + holidayDurationDays(holiday) - 1);
  return { start, end };
}

/**
 * Next occurrence of a plain (month, day) recurring date (personal dates —
 * always just a calendar anniversary, no special rule types) from `from`
 * onward — today if today matches, otherwise this year's or next year's.
 * @param {number} month - 1-12
 * @param {number} day
 * @param {Date} [from] - defaults to now
 */
export function nextOccurrenceOf(month, day, from = new Date()) {
  const fromUTC = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  let candidate = new Date(Date.UTC(fromUTC.getUTCFullYear(), month - 1, day));
  if (candidate < fromUTC) {
    candidate = new Date(Date.UTC(fromUTC.getUTCFullYear() + 1, month - 1, day));
  }
  return candidate;
}

/** Whole-day difference between two UTC-midnight dates. */
export function daysBetween(from, to) {
  return Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}
