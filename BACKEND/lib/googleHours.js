/**
 * Store Page opening hours from Google (client 27 Nov 2026, item 4). Pure: turns a Places API (New) Place Details response into the
 * shape the Store Page already uses (`weekly_hours` periods per weekday + single-date exceptions), in the business's local time.
 *
 *   - next seven days: Google's CURRENT hours (`currentOpeningHours`, holidays and exceptional closures included) when present;
 *   - otherwise Google's REGULAR hours (`regularOpeningHours`);
 *   - a temporarily / permanently closed listing = closed every day (an explicit Closed from Google is a valid result);
 *   - nothing usable = null, and the page keeps the hours saved in LocalGifts.
 */
const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
// Google counts days from Sunday = 0
const GOOGLE_DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const pad = (n) => String(n ?? 0).padStart(2, '0');
const hhmm = (point) => `${pad(point?.hour)}:${pad(point?.minute)}`;
const isoDate = (d) => (d?.year && d?.month && d?.day ? `${d.year}-${pad(d.month)}-${pad(d.day)}` : null);
const addDays = (dateStr, days) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const weekdayOf = (dateStr) => DAY_KEYS[(new Date(`${dateStr}T00:00:00Z`).getUTCDay() + 6) % 7];
const ALL_DAY = { open: '00:00', close: '23:59' };

/** A period without a close time: open around the clock (Google's 24/7 shape). Otherwise { open, close }; close < open = overnight. */
function toPeriod(p) {
  if (!p?.open) return null;
  if (!p.close) return { ...ALL_DAY };
  return { open: hhmm(p.open), close: hhmm(p.close) };
}

const emptyWeek = () => Object.fromEntries(DAY_KEYS.map((d) => [d, []]));
const byOpen = (a, b) => a.open.localeCompare(b.open);

/** { monday: [{open, close}], ... } from Google regular hours; null when Google gives no periods. */
export function weeklyFromGoogle(hours) {
  const periods = hours?.periods;
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const week = emptyWeek();
  if (periods.length === 1 && periods[0]?.open && !periods[0].close) {
    for (const d of DAY_KEYS) week[d] = [{ ...ALL_DAY }];
    return week;
  }
  for (const p of periods) {
    const day = GOOGLE_DAY[p?.open?.day];
    const period = toPeriod(p);
    if (day && period) week[day].push(period);
  }
  for (const d of DAY_KEYS) week[d].sort(byOpen);
  return week;
}

/**
 * The seven dates from `today` with Google's current hours. A date without a period is closed (current hours cover the whole week).
 * @returns {{ date: string, periods: {open,close}[], special: boolean }[]|null}
 */
export function daysFromGoogleCurrent(hours, today) {
  const periods = hours?.periods;
  if (!today || !Array.isArray(periods) || periods.length === 0) return null;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const special = new Set((hours.specialDays ?? []).map((s) => isoDate(s?.date)).filter(Boolean));
  if (periods.length === 1 && periods[0]?.open && !periods[0].close) {
    return dates.map((date) => ({ date, periods: [{ ...ALL_DAY }], special: special.has(date) }));
  }
  const byDate = new Map(dates.map((d) => [d, []]));
  let placed = 0;
  for (const p of periods) {
    // current periods carry their own date; without one (older shape) the weekday decides
    const date = isoDate(p?.open?.date) ?? dates.find((d) => weekdayOf(d) === GOOGLE_DAY[p?.open?.day]);
    const period = toPeriod(p);
    if (date && period && byDate.has(date)) { byDate.get(date).push(period); placed += 1; }
  }
  if (placed === 0) return null; // nothing falls in the coming week: treat as unavailable, not as a closed week
  return dates.map((date) => ({ date, periods: byDate.get(date).sort(byOpen), special: special.has(date) }));
}

/**
 * @param {object} place  Place Details response (businessStatus, currentOpeningHours, regularOpeningHours)
 * @param {string} today  YYYY-MM-DD in the business's timezone
 * @returns {{ source: 'google_current'|'google_regular'|'google_closed', weekly: object, days: object[]|null }|null}
 */
export function normalizeGoogleHours(place, today) {
  if (!place || !today) return null;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  if (place.businessStatus === 'CLOSED_TEMPORARILY' || place.businessStatus === 'CLOSED_PERMANENTLY') {
    return { source: 'google_closed', weekly: emptyWeek(), days: dates.map((date) => ({ date, periods: [], special: false })) };
  }
  const regular = weeklyFromGoogle(place.regularOpeningHours);
  const days = daysFromGoogleCurrent(place.currentOpeningHours, today);
  if (days) {
    // weekly backs up dates past the coming week (the status badge looks further ahead); built from the current week when needed
    const weekly = regular ?? Object.fromEntries(DAY_KEYS.map((d) => [d, days.find((x) => weekdayOf(x.date) === d)?.periods ?? []]));
    return { source: 'google_current', weekly, days };
  }
  if (regular) return { source: 'google_regular', weekly: regular, days: null };
  return null;
}
