/**
 * Give page hero calendar (client brief "Geven | UI & Stories Update V2", Dec 2026): the hero's background photo follows the annual
 * calendar, and exceptional weather may override it. Only the image changes; layout, copy and CTA stay fixed.
 *
 * HERO_IMAGES      one entry per moment: the photo and its crop (the subject must stay on the right, the copy sits on the left).
 *                  The current files are existing site photos used as stand-ins until the client supplies a photo per moment.
 * HERO_CALENDAR    first matching moment wins (holidays before seasons). Moving holidays use the Gift Calendar date rules.
 * WEATHER_HEROES   exceptional weather -> moment. No weather source is connected yet: resolveGiveHero() takes an optional
 *                  `weather` condition ('snow' | 'heatwave' | 'storm' ...) so a weather feed can be plugged in without touching the page.
 */
import { amsterdamToday, inRuleWindow, inYearWindow } from './seasonalDates';

const BOX = { src: '/give-home/hero-box.jpg', position: 'object-[88%_50%] sm:object-right' };
const FLOWERS = { src: '/give-home/banner-bedankje.jpg', position: 'object-[74%_50%] sm:object-[70%_50%]' };
const BIRTHDAY = { src: '/give-home/banner-verjaardag.jpg', position: 'object-[78%_50%] sm:object-[72%_50%]' };
const SNOW = { src: '/give-home/banner-kerst.jpg', position: 'object-[82%_50%] sm:object-right' };

export const HERO_IMAGES = {
  christmas: BOX,
  valentine: FLOWERS,
  easter: FLOWERS,
  mothers_day: FLOWERS,
  fathers_day: BIRTHDAY,
  winter: BOX,
  spring: FLOWERS,
  summer: BIRTHDAY,
  autumn: BIRTHDAY,
  snow: SNOW,
};

export const HERO_CALENDAR = [
  { key: 'christmas', match: (d) => inYearWindow(d, '11-15', '12-26') },
  { key: 'valentine', match: (d) => inYearWindow(d, '02-01', '02-14') },
  { key: 'easter', match: (d) => inRuleWindow('easter', d, 14, 1) },
  { key: 'mothers_day', match: (d) => inRuleWindow('mothers_day', d, 14) },
  { key: 'fathers_day', match: (d) => inRuleWindow('fathers_day', d, 14) },
  { key: 'winter', match: (d) => inYearWindow(d, '12-27', '02-29') },
  { key: 'spring', match: (d) => inYearWindow(d, '03-01', '05-31') },
  { key: 'summer', match: (d) => inYearWindow(d, '06-01', '08-31') },
  { key: 'autumn', match: () => true },
];

export const WEATHER_HEROES = { snow: 'snow' };

/** The hero moment key for a moment in time (+ optional exceptional weather condition). */
export function resolveGiveHero(now = new Date(), { weather = null } = {}) {
  const byWeather = weather ? WEATHER_HEROES[weather] : null;
  if (byWeather && HERO_IMAGES[byWeather]) return byWeather;
  const today = amsterdamToday(now);
  return HERO_CALENDAR.find((m) => m.match(today))?.key ?? 'autumn';
}
