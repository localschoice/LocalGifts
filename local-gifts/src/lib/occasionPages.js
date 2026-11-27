/** Give Home V15 occasion pages: small shared helpers (labels, countdown text, image source). */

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
const GIVE_OCCASION_FOR_PAGE = { kerst: 'christmas', verjaardag: 'birthday', bedankje: 'thanks', sinterklaas: 'sinterklaas', nieuwjaar: 'new_year', pasen: 'easter', valentijn: 'valentines' };
// #72 (24 Nov 2026): the page key travels along (&page=) so the results after Step 2 can show that occasion's own hero.
export const giveOccasionForPage = (pageKey) => GIVE_OCCASION_FOR_PAGE[pageKey] ?? null;
// Give results refinement (27 Nov 2026): the reverse, so the results banner can follow an occasion changed under "Wijzig je keuzes".
export const pageForGiveOccasion = (occasionKey) => Object.keys(GIVE_OCCASION_FOR_PAGE).find((page) => GIVE_OCCASION_FOR_PAGE[page] === occasionKey) ?? null;
export const giveOccasionHref = (pageKey) => (GIVE_OCCASION_FOR_PAGE[pageKey] ? `/give/wish?occasion=${GIVE_OCCASION_FOR_PAGE[pageKey]}&page=${encodeURIComponent(pageKey)}` : occasionHref(pageKey));
