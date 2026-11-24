/**
 * TASK 23 — small formatting helpers for the customer app. Deliberately a
 * separate file from the merchant app's own `src/lib/constants/sales.js`/
 * `redeem.js` money formatters (both merchant-scoped, always show 2
 * decimals) — the mocks show whole-euro prices with NO decimals ("€69",
 * "€50"), only showing decimals when the amount genuinely has cents.
 */
export function formatEuro(cents) {
  if (cents == null) return '';
  const euros = cents / 100;
  const hasCents = Math.round(cents) % 100 !== 0;
  return `€${euros.toLocaleString('en-NL', { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** "1.2 km" under 10km (1 decimal), "12 km" at/above (whole number) — matches the mocks' own formatting exactly (e.g. "800 m", "1.2 km"). */
export function formatDistance(meters) {
  if (meters == null) return null;
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function formatRating(average, count) {
  if (average == null || !count) return null;
  return `${average.toFixed(1)} (${count})`;
}

/**
 * TASK 25 — always 2 decimals, Dutch locale comma separator: matches mock
 * 008's own Payment-total/Pay-button copy exactly ("€69,00" — note this
 * differs from `formatEuro`'s whole-euro-when-possible convention used for
 * gift cards elsewhere; this is specifically the payment-total convention,
 * not a general replacement for `formatEuro`).
 */
export function formatEuroFull(cents) {
  if (cents == null) return '';
  return (cents / 100).toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });
}

/**
 * TASK 27 — "12 May 2027" / "25 August 2026" long-form date, the exact
 * format every My Gift / Reveal mock uses for validity/expiry/refund
 * dates. Factored out here (was inlined ad hoc at 4+ call sites across
 * `gift/[id]/page.js` and `RevealScreen.jsx`) so My Gift Detail's new call
 * sites don't reinvent the same `toLocaleDateString` options a fifth time.
 */
export function formatLongDate(iso, locale, timeZone = 'Europe/Amsterdam') {
  if (!iso) return null;
  // timeZone: a scheduled Gift's own scheduled_timezone when known; the product's one timezone otherwise.
  return new Date(iso).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: timeZone || 'Europe/Amsterdam' });
}

/** "31 okt 2028" / "31 Oct 2028": the full date (day, month, year) with a short month, in the reader's language (ONE MASTER §10 cards). */
export function formatShortDate(iso, locale, timeZone = 'Europe/Amsterdam') {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: timeZone || 'Europe/Amsterdam' }).replace('.', '');
}

/** "25 Aug 2026, 19:42" — the Use-history / redemption-timestamp format (mocks `024`/`025`: "Used on 25 Aug 2026, 19:42"). */
export function formatDateTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  // Always Amsterdam time (the product's one timezone, same as scheduling), so a delivery set for "00:00" never reads "03:00" on a phone in another timezone.
  const tz = 'Europe/Amsterdam';
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })}`;
}

/** An ISO instant as the Amsterdam wall-clock `{ date: 'YYYY-MM-DD', time: 'HH:mm' }` - the inverse of amsterdamLocalToUtcIso. */
export function utcIsoToAmsterdamParts(iso) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(iso)).reduce((a, x) => { a[x.type] = x.value; return a; }, {});
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
}

/**
 * TASK 34, TIME-01 fix (2026-09-06) — a real, live-confirmed bug, not a
 * theoretical DST edge case: `PersonaliseScreen.jsx`'s and
 * `RescheduleSheet.jsx`'s own `combineScheduledAt` both used to do
 * `new Date(\`${date}T${time}:00\`)` — a naive local-time string with no
 * timezone marker, which JS interprets in the BROWSER/DEVICE's own local
 * timezone, not necessarily Europe/Amsterdam. Confirmed live on this dev
 * machine (OS timezone `Asia/Karachi`, UTC+5, no DST): typing "20:00" as a
 * scheduled delivery time was stored as `15:00 UTC` and rendered back as
 * "16:00" in Europe/Amsterdam — a 4-hour discrepancy from what the
 * customer actually typed. Spec §20.4: "Interpret the selected 1.0
 * date/time in Europe/Amsterdam, store UTC." Any customer whose device
 * isn't set to Europe/Amsterdam (traveling, a misconfigured device, or
 * simply a non-Dutch timezone) would have silently gotten the wrong
 * scheduled delivery time.
 *
 * This is the standard dependency-free technique for "interpret this
 * wall-clock time as being in IANA zone X" using only `Intl` (no new
 * runtime dependency, matching this project's own established preference
 * — see `LocalizationProvider.jsx`'s own doc comment on the same
 * principle): read what Europe/Amsterdam's wall clock would show for a
 * naive-UTC guess, measure the drift, and correct by it. One pass is
 * sufficient since Europe/Amsterdam only ever has two possible offsets
 * (CET/UTC+1, CEST/UTC+2) and the correction converges immediately.
 * Verified live across the real 2026-10-25 DST-end boundary: the SAME
 * "20:00" wall-clock input on Oct 24 (CEST) and Oct 25 (CET) now correctly
 * produces different UTC instants (18:00 UTC vs 19:00 UTC) that both
 * render back as "20:00" in Europe/Amsterdam.
 */
export function amsterdamLocalToUtcIso(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const naiveUtc = new Date(`${dateStr}T${timeStr}:00Z`);
  if (isNaN(naiveUtc.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const parts = fmt.formatToParts(naiveUtc).reduce((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value;
    return acc;
  }, {});
  const hour = parts.hour === '24' ? '00' : parts.hour; // Intl's midnight edge case
  const asIfAmsterdam = new Date(`${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}:${parts.second}Z`);
  const driftMs = naiveUtc.getTime() - asIfAmsterdam.getTime();
  return new Date(naiveUtc.getTime() + driftMs).toISOString();
}

/**
 * Friendly "when will it be sent" label for a picked date ("YYYY-MM-DD") + time ("HH:mm"), judged by the
 * Europe/Amsterdam calendar: today / tomorrow -> the word + time, within the coming week -> the weekday + time,
 * anything later -> "23 October, 03:15". `words` carries the translated "today"/"tomorrow".
 */
export function formatScheduleLabel(date, time, locale, words = {}) {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return `${date} ${time ?? ''}`.trim();
  const loc = locale === 'nl' ? 'nl-NL' : 'en-GB';
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
  const day = new Date(Date.UTC(y, m - 1, d, 12));
  let label;
  if (days === 0) label = words.today ?? 'Today';
  else if (days === 1) label = words.tomorrow ?? 'Tomorrow';
  else if (days > 1 && days < 7) label = day.toLocaleDateString(loc, { weekday: 'long', timeZone: 'UTC' });
  else label = day.toLocaleDateString(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return time ? `${label}, ${time}` : label;
}
