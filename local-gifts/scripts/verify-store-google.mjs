// Store Page: embedded Google Map (click-to-load), Google directions and Google reviews in the Reviews tab. NL + EN, phone + desktop.
// Production build (APP, default :3100). API mocked in-browser; Google's iframe is intercepted (nothing reaches Google).
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/store-google-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const review = (i) => ({ author: `Gast ${i}`, author_url: `https://maps.google.com/u${i}`, author_photo: null, rating: 5 - (i % 2), text: `Heerlijk gegeten ${i}.`, language: 'nl', relative_time: '2 weken geleden', published_at: '2026-11-01T10:00:00Z', google_maps_uri: null });
const BASE = {
  id: 'loc-1', slug: 'noor', name: 'Bistro Noor', city: { name: 'Haarlem' }, address: 'Grote Markt 14, 2011 RD Haarlem', active: true, availability_state: 'live',
  coordinates: { lat: 52.381, lng: 4.636 }, category: 'Eat & Drink', category_nl: 'Eten & drinken', description_nl: 'Restaurant.', description_en: 'Restaurant.',
  weekly_hours: null, opening_hours: null, timezone: 'Europe/Amsterdam', special_dates: [], attributes: [], features: [], suitable_for: [], website: null, contact: {},
  rating_average: 4.7, rating_count: 2, reviews: [{ id: 'r1', overall_rating: 5, comment: 'Top LocalGifts ervaring', submitted_at: '2026-11-02T10:00:00Z' }, { id: 'r2', overall_rating: 4, comment: 'Prima', submitted_at: '2026-11-03T10:00:00Z' }],
  gifts: [], images: [], gallery: [], has_menu: false, has_menu_images: false, find_here: [],
};
const PLACES = {
  'loc-1': { ...BASE, google_place_id: 'ChIJbistroNoor0001', google_rating: { rating: 4.6, count: 1312, url: 'https://maps.google.com/?cid=123', name: 'Bistro Noor', reviews: [0, 1, 2, 3, 4].map(review) } },
  'loc-2': { ...BASE, id: 'loc-2', google_place_id: null, google_rating: null },
  'loc-3': { ...BASE, id: 'loc-3', rating_average: null, rating_count: 0, reviews: [], google_place_id: 'ChIJx0000000001', google_rating: { rating: 4.2, count: 8, url: 'https://maps.google.com/?cid=9', name: 'X', reviews: [review(1)] } },
};

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '375,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, 900));
    await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
    const seen = { lang: [], embeds: [] };
    await ctx.route('**/*', async (route) => {
      const req = route.request(); const url = new URL(req.url());
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
      if (url.hostname === 'www.google.com' && url.pathname.startsWith('/maps/embed')) { seen.embeds.push(url.toString()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body style="background:#e5e3df">map</body></html>' }); }
      if (url.port === '3001') {
        if (req.method() === 'OPTIONS') return json({});
        const m = url.pathname.match(/^\/api\/lg\/locations\/(loc-\d)$/);
        if (m) { seen.lang.push(url.searchParams.get('lang')); return json(PLACES[m[1]]); }
        if (url.pathname.startsWith('/api/lg/cms')) return json({});
        if (url.pathname === '/api/business/me') return json({}, 401);
        return json([]);
      }
      return url.hostname === 'localhost' ? route.continue() : route.abort();
    });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (id) => { await page.goto(`${APP}/place/${id}`, { waitUntil: 'networkidle' }); await page.locator('h1').first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(300); };

    await go('loc-1');
    ok(seen.lang.at(-1) === locale, `${tag} place request carries lang=${locale} (${seen.lang.at(-1)})`);
    // Location panel: open "Praktische informatie"
    await page.getByRole('button', { name: locale === 'nl' ? /Praktische informatie/ : /Practical information/ }).first().click();
    await page.getByTestId('place-map-consent').waitFor({ timeout: 5000 }).catch(() => {});
    ok(await page.getByTestId('place-map-consent').count() === 1 && seen.embeds.length === 0, `${tag} map waits for consent; Google not loaded yet`);
    const route = await page.getByTestId('place-route').getAttribute('href');
    ok(route?.startsWith('https://www.google.com/maps/dir/?api=1&destination=52.381%2C4.636') && route.includes('destination_place_id=ChIJbistroNoor0001'), `${tag} directions link: ${route}`);
    await page.getByTestId('place-map-show').click();
    await page.getByTestId('place-map-google').waitFor({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    const src = await page.locator('[data-testid=place-map-google] iframe').getAttribute('src').catch(() => '');
    ok(src.includes('/maps/embed/v1/place') && src.includes('q=place_id%3AChIJbistroNoor0001') && src.includes(`language=${locale}`), `${tag} embedded Google map on the linked listing`);
    ok((await page.locator('[data-testid=place-map-google] iframe').getAttribute('title'))?.includes('Bistro Noor'), `${tag} iframe has an accessible title`);
    await page.screenshot({ path: `${SHOTS}/map-${width}-${locale}.png` });
    // Reviews tab
    await page.getByRole('tab', { name: 'Reviews' }).first().click().catch(async () => { await page.getByText('Reviews', { exact: true }).first().click(); });
    await page.getByTestId('google-reviews').waitFor({ timeout: 5000 }).catch(() => {});
    ok(await page.getByTestId('google-review').count() === 5, `${tag} 5 Google reviews listed`);
    const sum = await page.getByTestId('google-reviews-summary').innerText().catch(() => '');
    ok(sum.includes(locale === 'nl' ? '4,6' : '4.6') && sum.includes(locale === 'nl' ? '1.312' : '1,312'), `${tag} Google summary ${sum}`);
    ok((await page.getByTestId('google-reviews-attribution').innerText()).includes(locale === 'nl' ? 'Reviews van Google' : 'Reviews from Google'), `${tag} Google attribution`);
    ok(await page.getByTestId('google-reviews-all').getAttribute('href') === 'https://maps.google.com/?cid=123', `${tag} link to all reviews on Google`);
    // 27 Nov 2026: with LocalGifts reviews, Google and LocalGifts are two tabs (Google first); the LocalGifts reviews are in the second
    await page.getByTestId('reviews-source-tab-lg').click();
    ok((await page.locator('main, body').first().innerText()).includes('Top LocalGifts ervaring'), `${tag} LocalGifts reviews still shown (LocalGifts tab)`);
    await page.getByTestId('reviews-source-tab-google').click();
    await page.getByTestId('google-reviews').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/reviews-${width}-${locale}.png`, fullPage: true });

    // Remembered consent: next place loads the map directly
    await go('loc-2');
    await page.getByRole('button', { name: locale === 'nl' ? /Praktische informatie/ : /Practical information/ }).first().click();
    await page.getByTestId('place-map-google').waitFor({ timeout: 5000 }).catch(() => {});
    const src2 = await page.locator('[data-testid=place-map-google] iframe').getAttribute('src').catch(() => '');
    ok(src2.includes('q=52.381%2C4.636'), `${tag} remembered choice; unlinked business uses coordinates`);
    ok(!(await page.getByTestId('place-route').getAttribute('href'))?.includes('destination_place_id'), `${tag} unlinked: directions without place id`);
    await page.getByRole('tab', { name: 'Reviews' }).first().click().catch(async () => { await page.getByText('Reviews', { exact: true }).first().click(); });
    await page.waitForTimeout(400);
    ok(await page.getByTestId('google-reviews').count() === 0, `${tag} no Google block without a linked listing`);

    // Only Google reviews (no LocalGifts reviews yet)
    await go('loc-3');
    await page.getByRole('tab', { name: 'Reviews' }).first().click().catch(async () => { await page.getByText('Reviews', { exact: true }).first().click(); });
    await page.getByTestId('google-reviews').waitFor({ timeout: 5000 }).catch(() => {});
    ok(await page.getByTestId('google-review').count() === 1, `${tag} Google reviews shown when there are no LocalGifts reviews`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
