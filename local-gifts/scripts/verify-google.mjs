// 16 Nov 2026 - Google address autocomplete (business sign-up) + Store Page Google rating, in a real browser, NL + EN.
// Production build on :3100; backend stub on :3001; every other host aborted. Nothing reaches Google or the live system.
//   node scripts/verify-google.mjs   (WIDTHS=375,1280 default; ENGINE=firefox supported)
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/google-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const PLACE = {
  id: 'loc-1', slug: 'noor', name: 'Bistro Noor', city: { name: 'Haarlem' }, address: 'Grote Markt 14, 2011 RD Haarlem', active: true, availability_state: 'live',
  coordinates: { lat: 52.381, lng: 4.636 }, category: 'Eat & Drink', category_nl: 'Eten & drinken', description_nl: 'Restaurant.', description_en: 'Restaurant.',
  weekly_hours: null, opening_hours: null, timezone: 'Europe/Amsterdam', special_dates: [], attributes: [], features: [], suitable_for: [], website: null, contact: {},
  rating_average: 4.7, rating_count: 12, reviews: [], gifts: [], images: [], gallery: [], has_menu: false, has_menu_images: false, find_here: [],
};
const PLACES = {
  'loc-1': { ...PLACE, google_rating: { rating: 4.6, count: 1312, url: 'https://maps.google.com/?cid=123', name: 'Bistro Noor' } },
  'loc-2': { ...PLACE, id: 'loc-2', google_rating: null },
  'loc-3': { ...PLACE, id: 'loc-3', google_rating: null, rating_average: null, rating_count: 0 },
};
const SUGGEST = [
  { label: 'Bistro Noor, Grote Markt, Haarlem, Nederland', place_id: 'ChIJbistroNoor0001', lat: null, lng: null, provider: 'google' },
  { label: 'Grote Markt 2, Haarlem, Nederland', place_id: 'ChIJgroteMarkt0002', lat: null, lng: null, provider: 'google' },
];
const DETAILS = {
  ChIJbistroNoor0001: { place_id: 'ChIJbistroNoor0001', label: 'Grote Markt 14, 2011 RD Haarlem', lat: 52.381, lng: 4.636, name: 'Bistro Noor', postcode: '2011 RD', is_business: true },
  ChIJgroteMarkt0002: { place_id: 'ChIJgroteMarkt0002', label: 'Grote Markt 2, 2011 RD Haarlem', lat: 52.3812, lng: 4.6362, name: null, postcode: '2011 RD', is_business: false },
};

const calls = [];
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const u = new URL(req.url, 'http://x'); const p = u.pathname;
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    calls.push({ m: req.method, p, q: Object.fromEntries(u.searchParams), body: body ? JSON.parse(body) : null });
    if (PLACES[p.replace('/api/lg/locations/', '')] && p.startsWith('/api/lg/locations/')) return send(200, PLACES[p.replace('/api/lg/locations/', '')]);
    if (p === '/api/geocode/search') return send(200, (u.searchParams.get('q') ?? '').length >= 3 ? SUGGEST : []);
    const d = p.match(/^\/api\/geocode\/place\/(.+)$/); if (d) return DETAILS[d[1]] ? send(200, DETAILS[d[1]]) : send(404, { error: 'x' });
    if (p === '/api/geocode/nearest-city') return send(200, { id: 'c1', name: 'Haarlem' });
    if (p === '/api/geocode/reverse') return send(200, { label: 'Grote Markt 15, Haarlem' });
    if (p === '/api/business/register') return send(400, { error: 'stub stops here' });
    if (p.startsWith('/api/lg/cms')) return send(200, {});
    if (p === '/api/business/me') return send(401, {});
    return send(200, []);
  });
});
await new Promise((r) => api.listen(3001, r));

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '375,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, 900));
    await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
    // Google Maps itself is loaded for real (map tiles + JS); everything else outside localhost is blocked.
    const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|ggpht\.com)$/;
    await ctx.route('**/*', (r) => { const h = new URL(r.request().url()).hostname; return h === 'localhost' || GOOGLE.test(h) ? r.continue() : r.abort(); });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (path) => { await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' }); await page.waitForTimeout(400); };

    // --- Store Page: Google rating ---
    await go('/place/loc-1');
    const g = page.locator('[data-testid=place-google-rating]');
    ok(await g.count() === 1, `${tag} Google rating shown when linked`);
    const gt = await g.innerText().catch(() => '');
    ok(gt.includes(locale === 'nl' ? '4,6' : '4.6'), `${tag} rating formatted per locale: "${gt}"`);
    ok(gt.includes(locale === 'nl' ? '1.312' : '1,312'), `${tag} count formatted per locale: "${gt}"`);
    ok(gt.includes('Google'), `${tag} says Google`);
    ok(await g.getAttribute('href') === 'https://maps.google.com/?cid=123', `${tag} links to Google Maps`);
    ok(await g.getAttribute('target') === '_blank', `${tag} opens in new tab`);
    const aria = await g.getAttribute('aria-label');
    ok(aria && aria.includes(locale === 'nl' ? 'Google-reviews' : 'Google reviews') && !aria.includes('{'), `${tag} aria label filled: ${aria}`);
    ok(await page.locator('[data-testid=place-rating]').count() === 0, `${tag} no double rating`);
    const box = await g.boundingBox(); ok(box && box.x + box.width <= width + 1, `${tag} rating fits on screen`);
    await page.screenshot({ path: `${SHOTS}/store-google-${width}-${locale}.png` });

    await go('/place/loc-2');
    ok(await page.locator('[data-testid=place-google-rating]').count() === 0, `${tag} unlinked: no Google rating`);
    ok((await page.locator('[data-testid=place-rating]').innerText().catch(() => '')).includes('4'), `${tag} unlinked: LocalGifts rating stays`);
    await go('/place/loc-3');
    ok(await page.locator('[data-testid=place-google-rating], [data-testid=place-rating]').count() === 0, `${tag} no ratings at all: nothing shown`);

    // --- Business sign-up: Google address autocomplete ---
    calls.length = 0;
    await go('/sign-up');
    await page.getByRole('button', { name: locale === 'nl' ? /Registreer je zaak/i : /Register your business/i }).first().click();
    const search = page.locator('[data-testid=address-search]');
    await search.waitFor({ timeout: 15000 });
    await search.fill('Bistro Noor Haarlem');
    const opt = page.getByRole('button', { name: /Bistro Noor, Grote Markt/ });
    await opt.waitFor({ timeout: 5000 }).catch(() => {});
    ok(await opt.count() === 1, `${tag} Google suggestions listed`);
    const searchCall = calls.find((c) => c.p === '/api/geocode/search');
    ok(searchCall?.q?.session?.length >= 8, `${tag} search sends a session token`);
    await opt.click().catch(() => {});
    await page.waitForTimeout(800);
    const placeCall = calls.find((c) => c.p.startsWith('/api/geocode/place/'));
    ok(placeCall?.p.endsWith('ChIJbistroNoor0001'), `${tag} picking resolves the place`);
    ok(placeCall?.q?.session === searchCall?.q?.session, `${tag} same session token for details (one billed session)`);
    ok(await search.inputValue() === 'Grote Markt 14, 2011 RD Haarlem', `${tag} address filled: ${await search.inputValue()}`);
    await page.waitForFunction(() => document.querySelector('[data-testid=address-map]')?.dataset.markers === '1', null, { timeout: 15000 }).catch(() => {});
    ok(await page.getByTestId('address-map').getAttribute('data-markers') === '1', `${tag} Google Maps pin placed on the map`);
    ok(await page.getByTestId('address-map').getAttribute('data-ready') === 'true' && await page.getByTestId('address-map-unavailable').count() === 0, `${tag} Google map loaded`);
    ok(calls.some((c) => c.p === '/api/geocode/nearest-city'), `${tag} city looked up`);

    // submit: payload carries the Google listing (stub answers 400, nothing is created)
    const fill = async (sel, v) => page.locator(sel).fill(v);
    await fill('#ownerName', 'Test Owner'); await fill('#email', 'owner@test.invalid');
    await fill('#password', 'Testpass123!'); await fill('#confirmPassword', 'Testpass123!');
    await fill('#businessName', 'Bistro Noor');
    await page.locator('#business-terms').check();
    await page.locator('form button[type=submit]').last().click();
    await page.waitForTimeout(1000);
    const reg = calls.find((c) => c.p === '/api/business/register');
    ok(reg?.body?.googlePlaceId === 'ChIJbistroNoor0001', `${tag} register sends googlePlaceId: ${reg?.body?.googlePlaceId}`);
    ok(reg?.body?.lat === 52.381 && reg?.body?.lng === 4.636, `${tag} register sends coordinates`);

    // a plain street address (not a business) does not link a listing
    calls.length = 0;
    await search.fill('Grote Markt 2 Haarlem');
    const opt2 = page.getByRole('button', { name: /Grote Markt 2, Haarlem/ });
    await opt2.waitFor({ timeout: 5000 }).catch(() => {});
    await opt2.click().catch(() => {});
    await page.waitForTimeout(800);
    await page.locator('form button[type=submit]').last().click();
    await page.waitForTimeout(1000);
    const reg2 = calls.find((c) => c.p === '/api/business/register');
    ok(reg2 && !reg2.body.googlePlaceId, `${tag} street address: no Google listing sent (${reg2?.body?.googlePlaceId})`);
    await page.screenshot({ path: `${SHOTS}/signup-google-${width}-${locale}.png` });

    ok(errs.length === 0, `${tag} no page errors: ${errs.join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
console.log(`${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
