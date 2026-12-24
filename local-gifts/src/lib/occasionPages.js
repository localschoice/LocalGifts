/** Give Home V15 occasion pages: small shared helpers (labels, countdown text, image source). */
import { amsterdamToday, daysUntilRule } from './seasonalDates';

export const occasionHref = (key) => `/give/occasions/${encodeURIComponent(key)}`;
export const ALL_MOMENTS_HREF = '/give/occasions';

/** Localized field of an { nl, en } object, falling back to the other language. */
export const pick = (obj, locale) => (locale === 'en' ? obj?.en || obj?.nl : obj?.nl || obj?.en) ?? '';

/** "Vandaag" on the day itself, "1 dag", "37 dagen"; null when the occasion has no countdown (Birthday, Thank You). */
export function countdownText(days, t) {
  if (days == null || days < 0) return null;
  if (days === 0) return t('occasions.today', 'Today');
  if (days === 1) return t('occasions.day', '1 day');
  return t('occasions.days', '{count} days').replace('{count}', String(days));
}

/** Admin images are either site assets ("/give-home/...") or uploaded https URLs; anything else is not rendered. */
export const safeImage = (src) => (typeof src === 'string' && (src.startsWith('/') || src.startsWith('https://')) ? src : null);

// Give Home (client 20 Nov 2026): tapping an occasion card opens Give Step 2 with that occasion already selected, through the existing
// Give deep link (/give/wish?occasion=<Give occasion key>, see Give1MomentScreen). Occasion pages and Give use different keys, so the
// launch pages are mapped here; an occasion page without a Give occasion keeps opening its own page.
const GIVE_OCCASION_FOR_PAGE = { kerst: 'christmas', verjaardag: 'birthday', bedankje: 'thanks', sinterklaas: 'sinterklaas', nieuwjaar: 'new_year', pasen: 'easter', valentijn: 'valentines', jubileum: 'anniversary' };
// #72 (24 Nov 2026): the page key travels along (&page=) so the results after Step 2 can show that occasion's own hero.
export const giveOccasionForPage = (pageKey) => GIVE_OCCASION_FOR_PAGE[pageKey] ?? null;
// Give results refinement (27 Nov 2026): the reverse, so the results banner can follow an occasion changed under "Wijzig je keuzes".
export const pageForGiveOccasion = (occasionKey) => Object.keys(GIVE_OCCASION_FOR_PAGE).find((page) => GIVE_OCCASION_FOR_PAGE[page] === occasionKey) ?? null;
export const giveOccasionHref = (pageKey) => (GIVE_OCCASION_FOR_PAGE[pageKey] ? `/give/wish?occasion=${GIVE_OCCASION_FOR_PAGE[pageKey]}&page=${encodeURIComponent(pageKey)}` : occasionHref(pageKey));

// Give page "Iets te vieren?" (brief Geven UI & Stories Update V2, Dec 2026): exactly three cards. Upcoming celebrations first (at most
// two, soonest first), then personal occasions, then the other active pages in Admin order. Bedankje is not part of the default three
// and only fills a slot when fewer than three other occasions are active. Every active page stays under the arrow ("Alle momenten").
export const CELEBRATE_COUNT = 3;
export const CELEBRATE_UPCOMING_DAYS = 45;
const CELEBRATE_MAX_UPCOMING = 2;
const CELEBRATE_PERSONAL = ['verjaardag', 'jubileum'];
const CELEBRATE_NOT_DEFAULT = ['bedankje'];
// Pages for moving celebrations get their real date from the Gift Calendar rules (Admin's countdown rule only covers fixed dates).
const MOVING_RULE_FOR_PAGE = { pasen: 'easter', moederdag: 'mothers_day', vaderdag: 'fathers_day' };

/** Days until an occasion page's next date (Admin countdown rule, else a moving-holiday rule); null when it has no actual date. */
export function occasionDays(o, now = new Date()) {
  if (o?.countdown_days != null && o.countdown_days >= 0) return o.countdown_days;
  const rule = MOVING_RULE_FOR_PAGE[o?.key];
  return rule ? daysUntilRule(rule, amsterdamToday(now)) : null;
}

/** The three occasion pages shown on the Give page, each with `days` (null = no countdown). */
const CELEBRATE_LATER_MAX_DAYS = 120;

export function pickCelebrateOccasions(occasions, now = new Date()) {
  const list = (occasions ?? []).map((o, i) => ({ ...o, days: occasionDays(o, now), order: i }));
  const regular = list.filter((o) => !CELEBRATE_NOT_DEFAULT.includes(o.key));
  const upcoming = regular.filter((o) => o.days != null && o.days <= CELEBRATE_UPCOMING_DAYS).sort((a, b) => a.days - b.days || a.order - b.order).slice(0, CELEBRATE_MAX_UPCOMING);
  const taken = new Set(upcoming.map((o) => o.key));
  const personal = CELEBRATE_PERSONAL.map((k) => regular.find((o) => o.key === k)).filter((o) => o && !taken.has(o.key));
  personal.forEach((o) => taken.add(o.key));
  const undated = regular.filter((o) => !taken.has(o.key) && o.days == null);
  // A dated moment more than ~4 months away (e.g. Christmas in summer) only fills a slot after Bedankje, so the row reads as "soon"
  const later = regular.filter((o) => !taken.has(o.key) && o.days != null).sort((a, b) => a.days - b.days);
  const near = later.filter((o) => o.days <= CELEBRATE_LATER_MAX_DAYS);
  const far = later.filter((o) => o.days > CELEBRATE_LATER_MAX_DAYS);
  const fill = list.filter((o) => CELEBRATE_NOT_DEFAULT.includes(o.key));
  return [...upcoming, ...personal, ...undated, ...near, ...fill, ...far].slice(0, CELEBRATE_COUNT);
}
