/**
 * Calendar helpers for the Give page (hero calendar, "Iets te vieren?" countdowns). Pure functions, dates as UTC midnights of the
 * Amsterdam calendar day. Easter and the nth-weekday rule follow the Gift Calendar's own rules (BACKEND/lib/holidayRules.js).
 */
const TZ = 'Europe/Amsterdam';
const DAY = 86400000;

/** Today's calendar date in Amsterdam, as a UTC midnight timestamp. */
export function amsterdamToday(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
}

/** Western Easter Sunday (Meeus/Jones/Butcher), UTC midnight. */
export function easterSunday(year) {
  const a = year % 19; const b = Math.floor(year / 100); const c = year % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

/** The nth weekday (0 = Sunday) of a month (1-12), UTC midnight. */
export function nthWeekday(year, month, weekday, nth) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return Date.UTC(year, month - 1, 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7);
}

/** Moving celebrations by rule: year -> UTC midnight of the day. */
export const MOVING_DATES = {
  easter: (y) => easterSunday(y),
  mothers_day: (y) => nthWeekday(y, 5, 0, 2), // 2nd Sunday of May (NL)
  fathers_day: (y) => nthWeekday(y, 6, 0, 3), // 3rd Sunday of June (NL)
};

/** Whole days from `today` to the next occurrence of a rule (0 on the day itself), or null for an unknown rule. */
export function daysUntilRule(rule, today) {
  const fn = MOVING_DATES[rule];
  if (!fn) return null;
  const y = new Date(today).getUTCFullYear();
  let target = fn(y);
  if (target < today) target = fn(y + 1);
  return Math.round((target - today) / DAY);
}

/** True when `today` lies in [day - lead, day + trail] of this year's occurrence of a rule. */
export function inRuleWindow(rule, today, lead, trail = 0) {
  const fn = MOVING_DATES[rule];
  if (!fn) return false;
  const day = fn(new Date(today).getUTCFullYear());
  return today >= day - lead * DAY && today <= day + trail * DAY;
}

/** True when `today` (UTC midnight) lies in the yearly window [from, to], each 'MM-DD'; a window may wrap over the new year. */
export function inYearWindow(today, from, to) {
  const d = new Date(today);
  const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  const n = (s) => Number(s.slice(0, 2)) * 100 + Number(s.slice(3, 5));
  const a = n(from); const b = n(to);
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}
