/**
 * Theme Calendar V3 (client banner pack, 29 Dec 2026): which of the 29 banner themes belongs to a Home seasonal row.
 *
 * The pack's rule: map the three images per theme to the EXISTING campaign / occasion records (no new occasion ids, no new scheduler).
 * A Home row maps through the Gift Calendar holiday it follows (holiday_key, migration 272), else through its own key, so a row Admin
 * creates later with the theme's key (e.g. 'halloween') picks up its banner too. The images are site assets in the customer app
 * (public/themes/<theme>/01-carrousel-banner.webp etc.); the app builds the path from the theme key returned here.
 */

export const THEME_KEYS = Object.freeze([
  'new-year', 'valentines', 'womens-day', 'easter', 'kings-day', 'mothers-day', 'grandparents-day', 'graduation', 'fathers-day',
  'thank-you', 'friendship', 'animal-day', 'halloween', 'sinterklaas', 'christmas', 'self-care', 'spring', 'summer', 'discover-local',
  'cosy-autumn', 'just-because', 'warm-gesture', 'lunar-new-year', 'eid-al-fitr', 'holi', 'eid-al-adha', 'diwali', 'hanukkah', 'birthday',
]);
const THEMES = new Set(THEME_KEYS);

/** Gift Calendar library_key -> theme. */
export const THEME_FOR_HOLIDAY = Object.freeze({
  new_year: 'new-year',
  new_years_eve: 'new-year',
  valentines_day: 'valentines',
  womens_day: 'womens-day',
  easter: 'easter',
  good_friday: 'easter',
  kings_day: 'kings-day',
  mothers_day: 'mothers-day',
  grandparents_day: 'grandparents-day',
  fathers_day: 'fathers-day',
  friendship_day: 'friendship',
  animal_day: 'animal-day',
  sinterklaas: 'sinterklaas',
  christmas: 'christmas',
  christmas_eve: 'christmas',
  chinese_new_year: 'lunar-new-year',
  eid_al_fitr: 'eid-al-fitr',
  eid_al_adha: 'eid-al-adha',
  diwali: 'diwali',
  hanukkah: 'hanukkah',
});

/** Home row key -> theme, for rows with a fixed window (no holiday) and the Dutch keys used so far. */
export const THEME_FOR_ROW_KEY = Object.freeze({
  kerst: 'christmas',
  nieuwjaar: 'new-year',
  valentijn: 'valentines',
  vrouwendag: 'womens-day',
  pasen: 'easter',
  koningsdag: 'kings-day',
  moederdag: 'mothers-day',
  grootouderdag: 'grandparents-day',
  geslaagd: 'graduation',
  vaderdag: 'fathers-day',
  bedankt: 'thank-you',
  bedankje: 'thank-you',
  vriendschap: 'friendship',
  dierendag: 'animal-day',
  sinterklaas: 'sinterklaas',
  suikerfeest: 'eid-al-fitr',
  offerfeest: 'eid-al-adha',
  chanoeka: 'hanukkah',
  lente: 'spring',
  zomer: 'summer',
  herfst: 'cosy-autumn',
  zomaar: 'just-because',
  verjaardag: 'birthday',
});

/** The banner theme of a Home carousel row, or null (the evergreen row and rows without a matching theme keep their own look). */
export function themeForCarousel(row) {
  if (!row || row.kind !== 'seasonal') return null;
  if (row.holiday_key && THEME_FOR_HOLIDAY[row.holiday_key]) return THEME_FOR_HOLIDAY[row.holiday_key];
  if (THEME_FOR_ROW_KEY[row.key]) return THEME_FOR_ROW_KEY[row.key];
  return THEMES.has(row.key) ? row.key : null;
}
