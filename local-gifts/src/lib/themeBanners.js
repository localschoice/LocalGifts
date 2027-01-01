/**
 * Theme Calendar V3 (client banner pack, 29 Dec 2026; decisions of 25 Dec 2026). 29 themes, three text-free images each, in
 * public/themes/<theme>/:
 *   home     01-carrousel-banner.webp  Home seasonal carousel: the theme of the campaign row Home shows (row.theme_key from the API).
 *   give     02-geven-banner.webp      Geven hero: the SAME campaign as Home; none running = the hero calendar's moment (lib/giveHero.js).
 *   results  03-resultaten-banner.webp Occasion banner on the results / occasion page: the occasion the visitor CHOSE, not the campaign.
 * Text, CTA and layout stay the existing UI's (no text in the images). Themes map onto the existing records only: Home rows (backend
 * lib/themeBanners.js), Give occasion keys and occasion-page keys below; anything without a theme keeps its current artwork.
 *
 * Preview: shown only when the app is built with NEXT_PUBLIC_THEME_CALENDAR_V3=1 (client: V3 stays in preview until approved).
 */
export const THEME_CALENDAR_V3 = process.env.NEXT_PUBLIC_THEME_CALENDAR_V3 === '1';

export const THEME_KEYS = [
  'new-year', 'valentines', 'womens-day', 'easter', 'kings-day', 'mothers-day', 'grandparents-day', 'graduation', 'fathers-day',
  'thank-you', 'friendship', 'animal-day', 'halloween', 'sinterklaas', 'christmas', 'self-care', 'spring', 'summer', 'discover-local',
  'cosy-autumn', 'just-because', 'warm-gesture', 'lunar-new-year', 'eid-al-fitr', 'holi', 'eid-al-adha', 'diwali', 'hanukkah', 'birthday',
];
const THEMES = new Set(THEME_KEYS);

const FILES = { home: '01-carrousel-banner.webp', give: '02-geven-banner.webp', results: '03-resultaten-banner.webp' };
// The pack: every image keeps its subject on the right, the copy sits on the left ("right center"). Home and Geven get much wider than
// the artwork on tablets / desktop, which would crop the LG gift tag at the bottom, so there the crop leans towards the bottom.
export const THEME_POSITION = 'object-[right_center]';
export const THEME_POSITION_BY_PLACEMENT = {
  home: 'object-[right_center] sm:object-[right_90%]',
  give: 'object-[right_center] lg:object-[right_80%]',
  results: 'object-[right_center]',
};

/** Public path of a theme's image for a placement ('home' | 'give' | 'results'), or null for an unknown theme. */
export function themeImage(theme, placement) {
  return THEMES.has(theme) && FILES[placement] ? `/themes/${theme}/${FILES[placement]}` : null;
}

/** Give occasion key (give3_options, kind occasion) -> theme. */
export const THEME_FOR_GIVE_OCCASION = {
  birthday: 'birthday',
  christmas: 'christmas',
  valentines: 'valentines',
  mothers_day: 'mothers-day',
  fathers_day: 'fathers-day',
  thanks: 'thank-you',
  just_because: 'just-because',
  sinterklaas: 'sinterklaas',
  new_year: 'new-year',
  easter: 'easter',
  graduated: 'graduation',
  graduation: 'graduation',
};

/** Occasion page key (Give Home pages) -> theme. Jubileum has no theme in the pack and keeps its own look. */
export const THEME_FOR_OCCASION_PAGE = {
  kerst: 'christmas',
  verjaardag: 'birthday',
  bedankje: 'thank-you',
  sinterklaas: 'sinterklaas',
  nieuwjaar: 'new-year',
  pasen: 'easter',
  valentijn: 'valentines',
  moederdag: 'mothers-day',
  vaderdag: 'fathers-day',
  geslaagd: 'graduation',
  zomaar: 'just-because',
};

/** Hero-calendar moment (lib/giveHero.js) -> theme, for the Geven hero when no campaign is running. Snow keeps its own photo. */
export const THEME_FOR_HERO_MOMENT = {
  christmas: 'christmas',
  valentine: 'valentines',
  easter: 'easter',
  mothers_day: 'mothers-day',
  fathers_day: 'fathers-day',
  winter: 'warm-gesture',
  spring: 'spring',
  summer: 'summer',
  autumn: 'cosy-autumn',
};

/** The results banner image for an occasion page / Give occasion, or null (keep the page's own image). */
export function resultsThemeImage({ pageKey = null, occasionKey = null } = {}) {
  const theme = THEME_FOR_OCCASION_PAGE[pageKey] ?? THEME_FOR_GIVE_OCCASION[occasionKey] ?? null;
  return themeImage(theme, 'results');
}

/** The Geven hero image: the Home campaign's theme first, else the hero-calendar moment's theme; null = keep the current photo. */
export function giveThemeImage({ campaignTheme = null, heroMoment = null } = {}) {
  return themeImage(campaignTheme, 'give') ?? themeImage(THEME_FOR_HERO_MOMENT[heroMoment], 'give');
}
