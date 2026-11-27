// Client 27 Nov 2026, Store Page items 3 + 4. Every API call is mocked in the browser.
//   Opening hours: Google current hours (holiday closure inside the coming week) win over regular and saved hours; Google regular hours
//   when there are no current hours; the hours saved in LocalGifts (with their special dates) when Google has none; "via Google" note.
//   Reviews: zero published LocalGifts reviews -> Google reviews directly, no tabs; first LocalGifts review -> tabs Google | LocalGifts,
//   each with its own rating; "Schrijf een review" in every state (signed out -> sign-in, back to the Reviews tab).
//   APP=http://localhost:3100 node scripts/verify-store-hours-reviews-27nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/store-hours-reviews-27nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const todayAms = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weekdayOf = (d) => DAYS[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7];
const dates = Array.from({ length: 7 }, (_, i) => addDays(todayAms, i));
const HOLIDAY = dates[2]; // closed by Google two days from now
const SHORT = dates[3]; // shorter Google hours three days from now
const week = (open, close) => Object.fromEntries(DAYS.map((d) => [d, [{ open, close }]]));

const GOOGLE_CURRENT = {
  source: 'google_current',
  weekly: week('10:00', '18:00'),
  days: dates.map((date) => ({ date, periods: date === HOLIDAY ? [] : date === SHORT ? [{ open: '12:00', close: '15:00' }] : [{ open: '10:00', close: '18:00' }], special: date === HOLIDAY || date === SHORT })),
};
const GOOGLE_REGULAR = { source: 'google_regular', weekly: { ...week('11:00', '19:00'), sunday: [] }, days: null };
const SAVED = week('09:00', '17:00');
const LG_SPECIAL = [{ id: 'sd1', date: dates[5], end_date: null, closed: true, periods: [], note: 'Studiedag' }];

const GOOGLE_RATING = { rating: 4.6, count: 214, url: 'https://maps.google.com/?cid=1', name: 'Bistro Noor', reviews: [{ author: 'Anne de Vries', author_url: 'https://www.google.com/maps/contrib/1', author_photo: null, rating: 5, text: 'Heerlijk gegeten.', relative_time: '2 weken geleden' }] };
const LG_REVIEWS = [{ overall_rating: 4, comment: 'Fijne Gift, goede service.', submitted_at: '2026-11-20T10:00:00Z' }, { overall_rating: 5, comment: 'Top!', submitted_at: '2026-11-21T10:00:00Z' }];

const PLACE = (extra = {}) => ({
  id: 'loc-1', slug: 'bistro', name: 'Bistro Noor', category: 'Eat & Drink', category_nl: 'Eten & Drinken', address: 'Schoterweg 30, 2021 HM Haarlem', city: { name: 'Haarlem' },
  coordinates: { lat: 52.39, lng: 4.63 }, images: [], gallery: [], gifts: [], reviews: [], attributes: [], special_dates: LG_SPECIAL, opening_hours: null, weekly_hours: SAVED,
  rating_average: null, rating_count: 0, timezone: 'Europe/Amsterdam', contact: { phone: '023 123 4567' }, store_facts: { offer: [], features: [], options: [] },
  google_rating: null, google_place_id: null, google_hours: null, hours_source: 'localgifts', ...extra,
});

const T = {
  nl: { closed: 'Gesloten', source: 'Openingstijden via Google', special: 'aangepaste tijden', write: 'Schrijf een review', tabLg: 'LocalGifts', attribution: 'Reviews van Google', empty: 'Nog geen reviews.' },
  en: { closed: 'Closed', source: 'Opening hours from Google', special: 'adjusted hours', write: 'Write a review', tabLg: 'LocalGifts', attribution: 'Reviews from Google', empty: 'No reviews yet.' },
};

const browser = await chromium.launch();
async function open({ width, locale, place }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Europe/Amsterdam' });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/locations/loc-1') return json(place);
    if (url.pathname === '/api/lg/locations/loc-1/review-access') return json({ state: 'sign_in' });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
async function openHours(page) {
  await page.getByTestId('place-panel-hours').waitFor({ timeout: 20000 });
  await page.locator('[data-testid=place-panel-hours] [data-info-panel-header]').first().click();
  await page.getByTestId('place-panel-hours-body').waitFor({ timeout: 5000 }).catch(() => {});
}
const rowText = (page, day) => text(page, `[data-testid=public-hours-${day}]`);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;

    // ── Hours A: Google current hours ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE({ google_hours: GOOGLE_CURRENT, hours_source: 'google' }) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await openHours(page);
      const holiday = await rowText(page, weekdayOf(HOLIDAY));
      ok(holiday.endsWith(L.closed) && holiday.includes(L.special), `${tag} Google holiday closure shown as Closed + marked (${holiday})`);
      const short = await rowText(page, weekdayOf(SHORT));
      ok(short.includes('12:00 – 15:00') && short.includes(L.special), `${tag} Google special hours shown (${short})`);
      const normal = await rowText(page, weekdayOf(dates[1]));
      ok(normal.includes('10:00 – 18:00') && !normal.includes(L.special), `${tag} Google current hours over the saved 09:00-17:00 (${normal})`);
      ok((await page.getByTestId('public-special-hours').count()) === 0, `${tag} saved LocalGifts special dates hidden while Google hours apply`);
      ok((await text(page, '[data-testid=place-hours-source]')) === L.source, `${tag} subtle "via Google" note`);
      ok((await text(page, '[data-testid=place-tile-hours]')).length > 0, `${tag} hours tile still shows a status`);
      ok(await noHScroll(page), `${tag} no horizontal scroll (current)`);
      await page.screenshot({ path: `${SHOTS}/hours-google-current-${locale}-${width}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} no page errors (current): ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Hours B: Google regular hours only ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE({ google_hours: GOOGLE_REGULAR, hours_source: 'google' }) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await openHours(page);
      ok((await rowText(page, 'monday')).includes('11:00 – 19:00'), `${tag} Google regular hours used without current hours`);
      ok((await rowText(page, 'sunday')).endsWith(L.closed), `${tag} Google regular Closed day shown as Closed`);
      ok((await text(page, '[data-testid=place-hours-source]')) === L.source, `${tag} "via Google" note (regular)`);
      ok(errs.length === 0, `${tag} no page errors (regular): ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Hours C: no Google hours -> saved LocalGifts hours ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE() });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await openHours(page);
      ok((await rowText(page, 'monday')).includes('09:00 – 17:00'), `${tag} saved LocalGifts hours when Google has none`);
      ok((await page.getByTestId('public-special-hours').count()) === 1, `${tag} saved special dates still listed`);
      ok((await page.getByTestId('place-hours-source').count()) === 0, `${tag} no Google note on saved hours`);
      ok(errs.length === 0, `${tag} no page errors (saved): ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Reviews R1: Google, no LocalGifts reviews -> Google directly, no tabs ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE({ google_rating: GOOGLE_RATING }) });
      await page.goto(`${APP}/place/loc-1?tab=reviews`, { waitUntil: 'networkidle' });
      await page.getByTestId('google-reviews').waitFor({ timeout: 20000 });
      ok((await page.getByTestId('reviews-source-tabs').count()) === 0, `${tag} no tabs while there are no LocalGifts reviews`);
      const g = await text(page, '[data-testid=google-review]');
      ok(g.includes('Anne de Vries') && g.includes('2 weken geleden'), `${tag} Google review with author + relative time (${g})`);
      ok((await text(page, '[data-testid=google-reviews-attribution]')) === L.attribution, `${tag} Google attribution`);
      ok((await text(page, '[data-testid=place-write-review-button]')) === L.write, `${tag} "${L.write}" available next to Google reviews`);
      await page.screenshot({ path: `${SHOTS}/reviews-google-only-${locale}-${width}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} no page errors (R1): ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Reviews R2: Google + first LocalGifts reviews -> tabs Google | LocalGifts ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE({ google_rating: GOOGLE_RATING, rating_average: 4.5, rating_count: 2, reviews: LG_REVIEWS }) });
      await page.goto(`${APP}/place/loc-1?tab=reviews`, { waitUntil: 'networkidle' });
      await page.getByTestId('reviews-source-tabs').waitFor({ timeout: 20000 });
      const labels = await page.locator('[data-testid=reviews-source-tabs] [role=tab]').allInnerTexts();
      ok(JSON.stringify(labels.map((s) => s.trim())) === JSON.stringify(['Google', L.tabLg]), `${tag} tabs in order Google | LocalGifts (${labels})`);
      ok((await page.getByTestId('reviews-source-tab-google').getAttribute('aria-selected')) === 'true', `${tag} Google tab first and selected`);
      ok((await page.getByTestId('google-reviews').count()) === 1 && (await text(page, '[data-testid=google-reviews-summary]')).includes(locale === 'en' ? '4.6' : '4,6'), `${tag} Google tab: own rating + reviews`);
      await page.getByTestId('reviews-source-tab-lg').click();
      ok((await page.getByTestId('google-reviews').count()) === 0, `${tag} LocalGifts tab hides Google reviews`);
      const lg = await text(page, '#reviews-source-panel');
      ok(lg.includes('4.5') && lg.includes('Fijne Gift, goede service.'), `${tag} LocalGifts tab: own rating + reviews (${lg.slice(0, 80)})`);
      ok((await page.getByTestId('place-write-review-button').count()) === 1, `${tag} "${L.write}" with tabs`);
      ok(await noHScroll(page), `${tag} no horizontal scroll (tabs)`);
      await page.screenshot({ path: `${SHOTS}/reviews-tabs-${locale}-${width}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} no page errors (R2): ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── Reviews R3: no Google, no reviews -> empty state + write; signed out -> sign-in back to the Reviews tab ──
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE() });
      await page.goto(`${APP}/place/loc-1?tab=reviews`, { waitUntil: 'networkidle' });
      await page.getByTestId('place-write-review-button').waitFor({ timeout: 20000 });
      ok((await text(page, '#place-tabpanel')).includes(L.empty), `${tag} empty state without any reviews`);
      await page.getByTestId('place-write-review-button').click();
      await page.waitForURL(/\/sign-in/, { timeout: 10000 }).catch(() => {});
      const u = new URL(page.url());
      ok(u.pathname === '/sign-in' && u.searchParams.get('next') === '/place/loc-1?tab=reviews', `${tag} signed out -> sign-in, back to the Reviews tab (${page.url()})`);
      ok(errs.length === 0, `${tag} no page errors (R3): ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
console.log(`\nverify-store-hours-reviews-27nov: ${pass} passed, ${fail} failed`);
if (fails.length) { for (const f of fails) console.log(`  FAIL ${f}`); process.exit(1); }
