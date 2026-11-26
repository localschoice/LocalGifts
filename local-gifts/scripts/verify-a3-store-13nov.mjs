// ONE MASTER 13 Nov 2026 §08-09 - A3 Business Store Page in a real browser, NL + EN, phone / tablet / desktop.
// APP (default production build on :3100; APP=http://localhost:3200 for the dev server); backend stub on :3001; every other host aborted. Nothing reaches the live system.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/a3-13nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const all = (p) => Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, p(d)]));
const weekly = all((d) => (d === 'monday' ? [] : d === 'friday' || d === 'saturday' ? [{ open: '17:00', close: '02:00' }] : [{ open: '12:00', close: '14:30' }, { open: '17:00', close: '23:00' }]));
const base = { status: 'published', availability_state: 'live', images: [], inclusions: [], validity_days: 730, location: { name: 'Bistro Noor' } };
const GIFTS = [
  { ...base, id: 'g-multi', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000, 10000], flexible_markup_cents: 0 },
  { ...base, id: 'g-offer', type: 'offer', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 6900, image_url: null },
  { ...base, id: 'g-lunch', type: 'offer', title_nl: 'Lunch & Brunch', title_en: 'Lunch & Brunch', price_cents: 2900, image_url: null },
  { ...base, id: 'g-4', type: 'offer', title_nl: 'High tea', title_en: 'High tea', price_cents: 3500, image_url: null },
];
const attr = (id, nl, en, icon, items) => ({ id, label_nl: nl, label_en: en, icon_key: icon, attributes: items.map(([a, b], i) => ({ id: `${id}-${i}`, label_nl: a, label_en: b })) });
const FULL = {
  id: 'loc-1', slug: 'noor', name: 'Bistro Noor', city: { name: 'Haarlem' }, address: 'Grote Markt 14, 2011 RD Haarlem', active: true, availability_state: 'live',
  coordinates: { lat: 52.381, lng: 4.636 }, category: 'Eat & Drink', category_nl: 'Eten & drinken', description_nl: 'Sfeervol restaurant met mediterrane keuken.', description_en: 'Atmospheric restaurant with Mediterranean cuisine.',
  weekly_hours: weekly, opening_hours: null, timezone: 'Europe/Amsterdam', special_dates: [{ id: 'sd1', date: '2026-12-25', closed: true, note: 'Kerst' }],
  attributes: [attr('a1', 'Aanbod', 'Offers', 'utensils', [['Diner', 'Dinner'], ['Lunch & brunch', 'Lunch & brunch']]), attr('a2', 'Keuken', 'Cuisine', 'chef-hat', [['Mediterraans', 'Mediterranean'], ['Italiaans', 'Italian']]), attr('a3', 'Dieet', 'Diet', 'leaf', [['Vegetarisch', 'Vegetarian']])],
  features: ['terrace', 'wheelchair_accessible'], suitable_for: [], website: 'https://bistronoor.example', contact: { phone: '023 532 4881', email: 'info@bistronoor.example' },
  rating_average: 4.7, rating_count: 312, reviews: [], gifts: GIFTS, images: [], gallery: [], has_menu: false, has_menu_images: false,
  find_here: [{ key: 'med', label_nl: 'Mediterraans', label_en: 'Mediterranean' }, { key: 'it', label_nl: 'Italiaans', label_en: 'Italian' }, { key: 'din', label_nl: 'Diner', label_en: 'Dinner' }],
  // Store Page refinement V2 (25 Nov 2026): the find panel reads these business-level rows, not the Gifts' attributes
  store_facts: { category_key: 'eat_drink', offer: [{ key: 'med', label_nl: 'Mediterraans', label_en: 'Mediterranean' }, { key: 'it', label_nl: 'Italiaans', label_en: 'Italian' }, { key: 'din', label_nl: 'Diner', label_en: 'Dinner' }], features: [{ key: 'facility.terrace', label_nl: 'Terras', label_en: 'Outdoor Seating' }], options: ['on_site'] },
};
// sparse: no hours, no contact, no attributes, no Admin choice, no gifts, no rating, no coordinates/address
const SPARSE = { ...FULL, id: 'loc-2', name: 'Kapsalon Knip', category: 'Services', category_nl: 'Diensten', weekly_hours: null, opening_hours: null, special_dates: [], attributes: [], features: [], store_facts: { category_key: 'services_care', offer: [], features: [], options: [] }, website: null, contact: {},
  rating_average: null, rating_count: 0, gifts: [], find_here: [], address: null, coordinates: null };
const ONE = { ...FULL, id: 'loc-3', find_here: [{ key: 'din', label_nl: 'Diner', label_en: 'Dinner' }] };
// 25 Nov fixes: real photos (city pill vs "Bekijk alle foto's"), a wide carousel (7 Gifts, as Soulfood Originals live: no desktop
// overflow) and the live address shapes (#3: "street number, city"; no street = only the city).
const PHOTOS = ['/home/carousel-kerst.jpg', '/discover/banner.jpg', '/give-home/hero-box.jpg'];
const WIDE = { ...FULL, id: 'loc-4', name: 'Soulfood Originals', address: 'Snelly, 38, Amsterdamstraat, Haarlem, Noord-Holland, Nederland, 2032 PR, Nederland', images: PHOTOS, gallery: PHOTOS.map((url) => ({ url, category: '', alt: '' })),
  gifts: [...GIFTS, ...GIFTS.slice(1).map((g, i) => ({ ...g, id: `${g.id}-b${i}`, title_nl: `${g.title_nl} extra lang voorbeeld`, title_en: `${g.title_en} extra long example` }))] };
const CITY_ONLY = { ...FULL, id: 'loc-5', address: 'Haarlem, North Holland, Netherlands' };

const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/api/lg/locations/loc-1') return send(200, FULL);
  if (p === '/api/lg/locations/loc-2') return send(200, SPARSE);
  if (p === '/api/lg/locations/loc-3') return send(200, ONE);
  if (p === '/api/lg/locations/loc-4') return send(200, WIDE);
  if (p === '/api/lg/locations/loc-5') return send(200, CITY_ONLY);
  if (p.startsWith('/api/lg/gifts/')) return send(200, { ...GIFTS[0], location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } } });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(401, {});
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const L = {
  nl: { tabs: ['Overzicht', 'Cadeaus', 'Reviews', 'Menukaart'], fh: 'Hier kom je voor', panels: ['Wat je hier kunt vinden', 'Praktische informatie', 'Openingstijden', 'Contact'], heading: 'Cadeaus van Bistro Noor', all: 'Alles bekijken', banner: 'Geef een lokaal cadeau', today: 'vandaag', cat: 'Eten & drinken', closed: 'Gesloten', range: '€25 – €100' },
  en: { tabs: ['Overview', 'Gifts', 'Reviews', 'Menu & Prices'], fh: "What you'll find", panels: ['What you’ll find here', 'Practical information', 'Opening hours', 'Contact'], heading: 'Gifts from Bistro Noor', all: 'See all', banner: 'Give a local gift', today: 'today', cat: 'Eat & Drink', closed: 'Closed', range: '€25 – €100' },
};
const todayKey = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Europe/Amsterdam' }).format(new Date()).toLowerCase();

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1024,1280,1440').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const T = L[locale]; const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, 900));
    await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (id) => { await page.goto(`${APP}/place/${id}`, { waitUntil: 'networkidle' }); await page.locator('h1').first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(400); };
    const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    const bodyOf = async (id) => page.locator(`[data-testid=place-panel-${id}-body]`).count();

    await go('loc-1');
    ok((await page.locator('[data-testid=place-city-pill]').innerText()).includes('Haarlem'), `${tag} hero city pill`);
    ok((await page.locator('[data-testid=place-rating]').innerText()).includes('4.7'), `${tag} rating 4.7 (312) beside the name`);
    // 2 x 2 tiles in order
    const tiles = await page.evaluate(() => ['place-tile-hours', 'place-tile-location', 'place-tile-category', 'place-find-here'].map((id) => { const e = document.querySelector(`[data-testid=${id}]`); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), tag: e.tagName, text: e.innerText.replace(/\s+/g, ' ') }; }));
    ok(tiles.every(Boolean) && tiles[0].y === tiles[1].y && tiles[2].y === tiles[3].y && tiles[0].x === tiles[2].x && tiles[1].x === tiles[3].x && tiles[2].y > tiles[0].y, `${tag} strict 2x2 grid: hours, location / category, find-here`);
    ok(tiles[1].text.includes('Haarlem') && tiles[2].text.includes(T.cat) && tiles[2].tag === 'DIV', `${tag} location = city; category not clickable`);
    ok(tiles[3].text.includes(T.fh) && tiles[3].text.includes(locale === 'nl' ? 'Mediterraans · Italiaans · Diner' : 'Mediterranean · Italian · Dinner'), `${tag} "${T.fh}" shows the 3 Admin-ordered offerings`);
    ok(!/\bRoute\b|Directions/.test(tiles.map((x) => x.text).join(' ')), `${tag} no Route tile in the grid`);
    const tabs = (await page.locator('[role=tab]').allInnerTexts()).map((x) => x.trim());
    ok(JSON.stringify(tabs) === JSON.stringify(T.tabs), `${tag} four tabs ${tabs.join('/')}`);
    // carousel + banner below the tabs
    const tabsY = await page.locator('[role=tablist]').evaluate((e) => e.getBoundingClientRect().bottom + window.scrollY);
    const carY = await page.locator('[data-testid=place-gift-carousel]').evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
    ok(carY >= tabsY - 1, `${tag} carousel sits below the tabs`);
    ok((await page.locator('[data-testid=place-gift-carousel] h2').innerText()).includes(T.heading) && (await page.locator('[data-testid=place-see-all]').innerText()).includes(T.all), `${tag} carousel heading + "${T.all}"`);
    ok(await page.locator('[data-testid=place-carousel-card]').count() === 4, `${tag} all 4 live Gifts in the carousel`);
    ok((await page.locator('[data-testid=place-carousel-card]').first().innerText()).replace(/\s+/g, ' ').includes(T.range), `${tag} multi-amount Value shows its real range ${T.range}`);
    ok(await page.locator('[data-testid=place-carousel-card]').first().getAttribute('href') === '/gift/g-multi?amount=2500', `${tag} carousel card opens the Gift Detail`);
    ok(await page.evaluate(() => [...document.querySelectorAll('[data-testid=place-carousel-card]')].every((c) => { const img = c.firstElementChild.getBoundingClientRect(); const title = c.lastElementChild.getBoundingClientRect(); const strip = c.parentElement.getBoundingClientRect(); if (title.left + 6 > strip.right) return true; /* scrolled out of view: not hit-testable */ const top = document.elementFromPoint(title.left + 6, title.top + 6); return img.bottom <= title.top + 1 && (!top || c.lastElementChild.contains(top)); })), `${tag} card art never covers the title`);
    ok((await page.locator('[data-testid=place-give-banner]').innerText()).includes(T.banner), `${tag} "${T.banner}" banner`);
    // four panels, all closed
    const titles = (await page.locator('[data-testid=place-panels] h3 button').allInnerTexts()).map((x) => x.split('\n')[0].trim());
    ok(JSON.stringify(titles) === JSON.stringify(T.panels), `${tag} four panels in order ${titles.join(' / ')}`);
    ok((await page.locator('[data-testid=place-panels] [aria-expanded=true]').count()) === 0, `${tag} all four panels closed by default`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-closed.png`, fullPage: true });
    // tiles open their panel
    await page.locator('[data-testid=place-tile-hours]').click(); await page.waitForTimeout(500);
    ok(await bodyOf('hours') === 1, `${tag} hours tile opens Openingstijden`);
    const todayRow = page.locator(`[data-testid=public-hours-${todayKey}]`);
    ok(await todayRow.getAttribute('data-today') === 'true' && (await todayRow.innerText()).includes(T.today), `${tag} today (${todayKey}) highlighted "${T.today}"`);
    ok((await page.locator('[data-testid=public-hours-monday]').innerText()).includes(T.closed) && (await page.locator('[data-testid=public-hours-friday]').innerText()).includes('17:00 – 02:00'), `${tag} closed day + overnight span`);
    ok((await page.locator('[data-testid=public-hours-tuesday]').innerText()).includes('12:00 – 14:30, 17:00 – 23:00'), `${tag} split intervals`);
    ok(await page.locator('[data-testid=public-special-hours]').count() === 1, `${tag} special (holiday) date listed`);
    await page.locator('[data-testid=place-tile-location]').click(); await page.waitForTimeout(500);
    ok(await bodyOf('practical') === 1 && await bodyOf('hours') === 1, `${tag} location tile opens Praktische informatie; hours stays open (independent)`);
    ok((await page.locator('[data-testid=place-address]').innerText()).trim() === 'Grote Markt 14, Haarlem', `${tag} #3 address "street number, city" (no postcode)`);
    ok((await page.locator('[data-testid=place-panel-practical-body]').innerText()).includes('Grote Markt 14') && await page.locator('[data-testid=place-route]').count() === 1 && await page.locator('[data-testid=place-copy-address]').count() === 1, `${tag} address + copy + Route inside the panel`);
    await page.locator('[data-testid=place-find-here]').click(); await page.waitForTimeout(500);
    const find = (await page.locator('[data-testid=place-panel-find-body]').innerText()).replace(/\s+/g, ' ');
    ok(find.includes(locale === 'nl' ? 'Mediterraans · Italiaans' : 'Mediterranean · Italian') && find.includes(locale === 'nl' ? 'Terras' : 'Outdoor Seating'), `${tag} find-here tile opens Wat je hier kunt vinden (cuisine + facilities)`);
    await page.locator('[data-testid=place-panel-contact] h3 button').click(); await page.waitForTimeout(300);
    ok(await page.locator('[data-testid=place-panel-contact-body] a[href^="tel:"]').count() === 1 && await page.locator('[data-testid=place-panel-contact-body] a[href^="mailto:"]').count() === 1, `${tag} contact: phone + email actions`);
    await page.locator('[data-testid=place-panel-hours] h3 button').click(); await page.waitForTimeout(300);
    ok(await bodyOf('hours') === 0 && await bodyOf('practical') === 1, `${tag} closing one panel leaves the others open`);
    ok(await noH(), `${tag} no horizontal scroll (panels open)`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-open.png`, fullPage: true });
    // See all -> Cadeaus tab, carousel not repeated there
    await page.locator('[data-testid=place-see-all]').click(); await page.waitForURL(/tab=gifts/, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(600);
    ok(page.url().includes('tab=gifts') && await page.locator('[data-testid=place-gift-carousel]').count() === 0, `${tag} "${T.all}" opens the Cadeaus tab (no duplicate carousel)`);

    await go('loc-3');
    ok((await page.locator('[data-testid=place-find-here]').innerText()).replace(/\s+/g, ' ').includes(locale === 'nl' ? 'Diner' : 'Dinner') && !(await page.locator('[data-testid=place-find-here]').innerText()).includes('·'), `${tag} one Admin offering: shown alone, no filler`);

    // real photos + wide carousel: the city pill never covers "Bekijk alle foto's"; no horizontal page scroll on any width
    await go('loc-4');
    const hero = await page.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); const c = r('[data-testid=place-city-pill]'); const v = r('[data-testid=view-all-photos]'); return c && v ? { overlap: !(c.right <= v.left || v.right <= c.left || c.bottom <= v.top || v.bottom <= c.top), cityTop: c.top < v.top } : null; });
    ok(hero && !hero.overlap && hero.cityTop, `${tag} photos: city pill (top) and "view all photos" (bottom) both visible ${JSON.stringify(hero)}`);
    ok(await page.locator('[data-testid=place-carousel-card]').count() === 7, `${tag} wide carousel: 7 Gifts`);
    ok(await noH(), `${tag} wide carousel: no horizontal page scroll (${await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)}px)`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-photos.png` });
    await page.locator('[data-testid=place-panel-practical] h3 button').click(); await page.waitForTimeout(300);
    ok((await page.locator('[data-testid=place-address]').innerText()).trim() === 'Amsterdamstraat 38, Haarlem', `${tag} #3 Nominatim address -> "Amsterdamstraat 38, Haarlem"`);
    await go('loc-5');
    await page.locator('[data-testid=place-panel-practical] h3 button').click(); await page.waitForTimeout(300);
    ok((await page.locator('[data-testid=place-address]').innerText()).trim() === 'Haarlem', `${tag} #3 no street: only the city (${await page.locator('[data-testid=place-address]').innerText()})`);

    await go('loc-2');
    ok(await page.locator('[data-testid=place-find-here]').count() === 0, `${tag} no Admin offerings: tile 4 hidden`);
    ok(await page.locator('[data-testid=place-tile-hours]').count() === 0, `${tag} unknown hours: no hours tile (never "closed")`);
    ok(await page.locator('[data-testid=place-gift-carousel]').count() === 0, `${tag} no Gifts: no carousel, no banner`);
    ok(await page.locator('[data-testid=place-rating]').count() === 0, `${tag} no reviews: no stars`);
    const sparsePanels = await page.locator('[data-testid=place-panels] > section').count();
    ok(sparsePanels === 0, `${tag} empty panels are not rendered (${sparsePanels})`);
    ok(await noH(), `${tag} sparse: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-sparse.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
