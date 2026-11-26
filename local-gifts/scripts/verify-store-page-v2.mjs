// Store Page refinement V2 (client 25 Nov 2026): "Wat je hier kunt vinden" as three business-level rows (Aanbod / Kenmerken &
// voorzieningen / Mogelijkheden) with the options note, empty rows hidden, the whole section hidden when empty, category colours,
// NL/EN copy, mobile wrapping, other panels unchanged. Every API call is mocked in the browser.
//   APP=http://localhost:3100 node scripts/verify-store-page-v2.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/store-page-v2-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const V = (key, nl, en) => ({ key, label_nl: nl, label_en: en });
const FULL = { category_key: 'eat_drink', offer: [V('lunch', 'Lunch', 'Lunch'), V('dinner', 'Diner', 'Dinner'), V('drinks', 'Borrelen', 'Drinks')], features: [V('facility.terrace', 'Terras', 'Outdoor Seating'), V('accessibility.wheelchair', 'Rolstoelvriendelijk', 'Wheelchair Accessible'), V('environment.indoors', 'Binnen', 'Indoor')], options: ['on_site', 'pickup', 'delivery', 'at_home'] };
const PLACE = (facts, extra = {}) => ({ id: 'loc-1', slug: 'bistro', name: 'Bistro Noor', category: 'Eat & Drink', category_nl: 'Eten & Drinken', address: 'Schoterweg 30, 2021 HM Haarlem', city: { name: 'Haarlem' }, coordinates: { lat: 52.39, lng: 4.63 }, images: [], gallery: [], gifts: [], reviews: [], attributes: [{ id: 'old', label_nl: 'Met wie?', label_en: 'With whom?', attributes: [{ id: 'x', label_nl: 'Voor twee', label_en: 'For two' }] }], special_dates: [], opening_hours: { mon: [{ open: '09:00', close: '17:00' }] }, weekly_hours: null, rating_count: 0, timezone: 'Europe/Amsterdam', contact: { phone: '023 123 4567' }, store_facts: facts, ...extra });
const T = {
  nl: { title: 'Wat je hier kunt vinden', sub: 'Aanbod, kenmerken en mogelijkheden.', offer: 'Aanbod', features: 'Kenmerken & voorzieningen', options: 'Mogelijkheden', optionsText: 'In de zaak · Afhalen · Bezorging · Aan huis', note: 'Bekijk per Gift welke mogelijkheden gelden.', offerText: 'Lunch · Diner · Borrelen', featuresText: 'Terras · Rolstoelvriendelijk · Binnen', others: ['Praktische informatie', 'Openingstijden', 'Contact'] },
  en: { title: 'What you’ll find here', sub: 'What’s on offer, features and available options.', offer: 'What’s on offer', features: 'Features & facilities', options: 'Available options', optionsText: 'At the business · Pickup · Delivery · At the customer’s location', note: 'Check each Gift for available options.', offerText: 'Lunch · Dinner · Drinks', featuresText: 'Outdoor Seating · Wheelchair Accessible · Indoor', others: ['Practical information', 'Opening hours', 'Contact'] },
};
// the shared category colours (lib/categoryColors.js `icon`), as the browser reports them
const ICON_RGB = { shops: 'rgb(214, 40, 40)', eat_drink: 'rgb(8, 123, 64)', experiences: 'rgb(233, 107, 0)', services_care: 'rgb(8, 117, 181)' };
// the section's header tile (25 Nov fix): the category's soft tint (`tint`) behind the category icon in the category colour
const TINT_RGB = { shops: 'rgb(253, 236, 236)', eat_drink: 'rgb(231, 244, 236)', experiences: 'rgb(255, 240, 227)', services_care: 'rgb(230, 241, 249)' };
const tileOf = (page) => page.locator('[data-testid=place-panel-find] [data-panel-tile]').evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e).color, icon: e.querySelector('svg')?.getAttribute('class') ?? '' }));
const TILE_ICON = { shops: 'shopping-bag', eat_drink: 'utensils', experiences: 'ticket', services_care: 'flower' };

const browser = await chromium.launch();
async function open({ width, locale, place }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/locations/loc-1') return json(place);
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
async function openFind(page) {
  await page.locator('[data-testid=place-panel-find] [data-info-panel-header]').first().click();
  await page.getByTestId('place-panel-find-body').waitFor({ timeout: 5000 }).catch(() => {});
}

for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [375, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    // full: three rows + note
    {
      const { ctx, page, errs } = await open({ width, locale, place: PLACE(FULL) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.getByTestId('place-panel-find').waitFor({ timeout: 20000 });
      const head = await text(page, '[data-testid=place-panel-find] [data-info-panel-header]');
      ok(head.includes(L.title) && head.includes(L.sub), `${tag} section title + subtitle (${head})`);
      await openFind(page);
      const rows = await page.locator('[data-testid=place-panel-find-body] [data-testid^=place-find-]').evaluateAll((els) => els.map((e) => e.dataset.testid));
      ok(JSON.stringify(rows) === JSON.stringify(['place-find-offer', 'place-find-features', 'place-find-options', 'place-find-options-note']), `${tag} exactly three rows + note, in order (${rows})`);
      ok((await text(page, '[data-testid=place-find-offer]')) === `${L.offer} ${L.offerText}`, `${tag} Aanbod row (${await text(page, '[data-testid=place-find-offer]')})`);
      ok((await text(page, '[data-testid=place-find-features]')) === `${L.features} ${L.featuresText}`, `${tag} features row`);
      ok((await text(page, '[data-testid=place-find-options]')) === `${L.options} ${L.optionsText}`, `${tag} options row with the approved option labels`);
      ok((await text(page, '[data-testid=place-find-options-note]')) === L.note, `${tag} microcopy below the options row`);
      const body = await text(page, '[data-testid=place-panel-find-body]');
      ok(!/Met wie|With whom|Voor twee|For two/.test(body), `${tag} no Gift-derived rows any more`);
      const colours = await page.locator('[data-testid=place-panel-find-body] [data-testid^=place-find-] > span:first-child').evaluateAll((els) => els.map((e) => getComputedStyle(e).color));
      ok(colours.length === 3 && colours.every((c) => c === ICON_RGB.eat_drink), `${tag} row icons in the category colour (${colours})`);
      const tile = await tileOf(page);
      ok(tile.bg === TINT_RGB.eat_drink && tile.color === ICON_RGB.eat_drink && tile.icon.includes(TILE_ICON.eat_drink), `${tag} header tile in the category tint + colour + icon (${JSON.stringify(tile)})`);
      const otherTiles = await page.locator('[data-info-panel]:not([data-info-panel=find]) [data-panel-tile]').evaluateAll((els) => els.map((e) => getComputedStyle(e).color));
      ok(otherTiles.length === 3 && new Set(otherTiles).size === 1 && otherTiles[0] !== ICON_RGB.eat_drink, `${tag} the other three panels keep the red tile (${otherTiles[0]})`);
      const others = await page.locator('[data-info-panel] [data-info-panel-header]').allInnerTexts();
      ok(L.others.every((o) => others.some((x) => x.includes(o))), `${tag} Practical information / Opening hours / Contact unchanged`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
      if (width < 1024) {
        const h = await page.getByTestId('place-find-options').evaluate((e) => e.getBoundingClientRect().height);
        ok(h > 30, `${tag} long options value wraps naturally (${Math.round(h)}px)`);
      }
      if (width !== 1280) await page.getByTestId('place-panel-find').screenshot({ path: `${SHOTS}/find-${width}-${locale}.png` });
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    if (width !== 390) continue;
    // empty rows hidden; options note only with the options row
    for (const [name, facts, expected] of [
      ['offer only', { ...FULL, features: [], options: [] }, ['place-find-offer']],
      ['options only', { ...FULL, offer: [], features: [], options: ['pickup'] }, ['place-find-options', 'place-find-options-note']],
      ['features + options', { ...FULL, offer: [], options: ['on_site', 'at_home'] }, ['place-find-features', 'place-find-options', 'place-find-options-note']],
    ]) {
      const { ctx, page } = await open({ width, locale, place: PLACE(facts) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.getByTestId('place-panel-find').waitFor({ timeout: 20000 });
      await openFind(page);
      const rows = await page.locator('[data-testid=place-panel-find-body] [data-testid^=place-find-]').evaluateAll((els) => els.map((e) => e.dataset.testid));
      ok(JSON.stringify(rows) === JSON.stringify(expected), `${tag} ${name}: only populated rows (${rows})`);
      await ctx.close();
    }
    // nothing at all: the whole section hidden, the others stay
    {
      const { ctx, page } = await open({ width, locale, place: PLACE({ category_key: 'shops', offer: [], features: [], options: [] }) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.locator('[data-info-panel]').first().waitFor({ timeout: 20000 });
      ok(await page.getByTestId('place-panel-find').count() === 0, `${tag} empty: whole section hidden`);
      ok(await page.locator('[data-info-panel]').count() === 3, `${tag} empty: the three other sections remain`);
      await ctx.close();
    }
    // all four categories use their own colour
    for (const cat of ['shops', 'experiences', 'services_care']) {
      const { ctx, page } = await open({ width, locale, place: PLACE({ ...FULL, category_key: cat }) });
      await page.goto(`${APP}/place/loc-1`, { waitUntil: 'networkidle' });
      await page.getByTestId('place-panel-find').waitFor({ timeout: 20000 });
      await openFind(page);
      const c = await page.locator('[data-testid=place-find-offer] > span:first-child').evaluate((e) => getComputedStyle(e).color);
      ok(c === ICON_RGB[cat], `${tag} ${cat}: category colour (${c})`);
      const tile = await tileOf(page);
      ok(tile.bg === TINT_RGB[cat] && tile.color === ICON_RGB[cat] && tile.icon.includes(TILE_ICON[cat]), `${tag} ${cat}: header tile ${JSON.stringify(tile)}`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
