// The browser copy of BACKEND/lib/openingHours.js's status logic, so the Store Page badge can update every minute without a refetch.
// Keep the two in step: BACKEND/__tests__/a4.hours.test.js runs both over the same cases. It always works in the LOCATION's timezone,
// never the visitor's, and resolves single date > date range > weekly hours for the day in question.
//
// Returns STRUCTURED data, not pre-built text: OpeningStatusBadge.jsx composes the display string via `t()`.

const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DEFAULT_TIMEZONE = 'Europe/Amsterdam';
const END_OF_DAY = '23:59';

const padTime = (value) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
};

function parseLegacyRange(range) {
  if (typeof range !== 'string') return [];
  const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(range.trim());
  return m ? [{ open: padTime(m[1]), close: padTime(m[2]) }] : [];
}

/** { monday: [{ open, close }], ... } from `weekly_hours`, or the older `opening_hours` strings. */
export function getWeeklyPeriods(place) {
  const weekly = place?.weekly_hours;
  const out = {};
  for (const day of DAY_KEYS) {
    out[day] = weekly && typeof weekly === 'object'
      ? (Array.isArray(weekly[day]) ? weekly[day].map((p) => ({ open: padTime(p.open), close: padTime(p.close) })) : [])
      : parseLegacyRange(place?.opening_hours?.[day]);
  }
  return out;
}

const addDays = (dateStr, days) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const weekdayOf = (dateStr) => DAY_KEYS[(new Date(`${dateStr}T00:00:00Z`).getUTCDay() + 6) % 7];
const isRange = (e) => !!e.end_date && e.end_date !== e.date;

function exceptionPeriods(e) {
  if (e.closed) return [];
  if (Array.isArray(e.periods) && e.periods.length) return e.periods.map((p) => ({ open: padTime(p.open), close: padTime(p.close) }));
  if (e.open_time && e.close_time) return [{ open: padTime(e.open_time), close: padTime(e.close_time) }];
  return [];
}

export function resolveDayHours(place, dateStr) {
  const list = place?.special_dates ?? [];
  const single = list.find((e) => !isRange(e) && e.date === dateStr);
  const winner = single ?? list.find((e) => isRange(e) && e.date <= dateStr && dateStr <= e.end_date);
  if (winner) return { periods: exceptionPeriods(winner), exception: winner };
  return { periods: getWeeklyPeriods(place)[weekdayOf(dateStr)], exception: null };
}

export function getLocalNow(timeZone, now = new Date()) {
  let formatter;
  const options = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
  try {
    formatter = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: timeZone || DEFAULT_TIMEZONE });
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', { ...options, timeZone: DEFAULT_TIMEZONE });
  }
  const parts = Object.fromEntries(formatter.formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// Overnight: a day's last period may end after midnight (close < open), see BACKEND/lib/openingHours.js.
const isOvernight = (period) => !!period && period.close < period.open;
const periodCovers = (period, time) => (isOvernight(period)
  ? time >= period.open
  : time >= period.open && (time < period.close || (period.close === END_OF_DAY && time === END_OF_DAY)));

function currentPeriod(place, date, time) {
  const own = resolveDayHours(place, date).periods.find((p) => periodCovers(p, time));
  if (own) return own;
  const lastYesterday = resolveDayHours(place, addDays(date, -1)).periods.at(-1);
  return isOvernight(lastYesterday) && time < lastYesterday.close ? lastYesterday : null;
}
const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// `input` is a place. A bare { monday: 'HH:MM-HH:MM' } map (older callers) still works, in the default timezone.
export function getOpeningStatus(input, now = new Date()) {
  if (!input || Object.keys(input).length === 0) return null;
  const place = 'weekly_hours' in input || 'opening_hours' in input ? input : { opening_hours: input };
  const hasHours = place.weekly_hours || (place.opening_hours && Object.keys(place.opening_hours).length > 0) || place.special_dates?.length;
  if (!hasHours) return null;

  const { date, time } = getLocalNow(place.timezone, now);
  const current = currentPeriod(place, date, time);
  if (current) return { status: 'open', closesAt: current.close };

  const nowMinutes = toMinutes(time);
  for (let offset = 0; offset <= 60; offset += 1) {
    const dateStr = addDays(date, offset);
    const next = resolveDayHours(place, dateStr).periods.find((p) => offset > 0 || p.open > time);
    if (!next) continue;
    const diff = offset * 1440 + toMinutes(next.open) - nowMinutes;
    if (diff <= 1440) return { status: 'soon', hours: Math.floor(diff / 60), minutes: diff % 60 };
    return { status: 'closed', day: offset <= 7 ? weekdayOf(dateStr) : null, date: dateStr };
  }
  return { status: 'closed', day: null, date: null };
}
