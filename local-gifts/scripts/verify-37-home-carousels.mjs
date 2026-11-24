// #37 (client 24 Nov 2026): two Admin-curated Home carousels (seasonal with background + evergreen), hidden when empty; homepage
// "why" cards open the three brand pages. API mocked in the browser.   APP=http://localhost:3100 node scripts/verify-37-home-carousels.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/37-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const gift = (id, title, type, price) => ({ id, type, title_nl: title, title_en: title, price_cents: price, value_cents: type === 'value' ? price : null, image_url: null, images: [], location: { id: 'l1', name: 'Restaurant De Kolk', city: { name: 'Haarlem' } }, availability_state: 'live', is_available: true });
const ROWS = {
  seasonal: { key: 'kerst', kind: 'seasonal', title: { nl: 'Verras iemand met kerst', en: 'Surprise someone this Christmas' }, subtitle: { nl: 'Bijzondere cadeaus voor dit moment, gewoon uit de buurt.', en: 'Special gifts for this moment, right from your neighbourhood.' }, see_all_href: '/give/occasions/kerst', background_image_url: '/home/carousel-kerst.jpg', gifts: [gift('g1', 'Diner voor twee', 'offer', 7500), gift('g2', 'Ontspanningsmassage', 'value', 5000), gift('g3', 'High tea voor twee', 'offer', 4900), gift('g4', 'Bloemen', 'value', 2500)] },
  evergreen: { key: 'blij', kind: 'evergreen', title: { nl: 'Cadeaus om blij van te worden', en: 'Gifts to make someone happy' }, subtitle: { nl: 'Ontdek onze selectie van lokale cadeaus.', en: 'Discover our selection of local gifts.' }, see_all_href: '/discover', background_image_url: null, gifts: [gift('g5', 'Bloemenbon', 'value', 2500), gift('g6', 'Wellness', 'offer', 9900)] },
};

const CATS = [
  { id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1, description_nl: 'Van alledaags tot uniek.', description_en: 'From everyday to unique.' },
  { id: '9a3dae7b-2340-4373-bc39-fe41027f59f3', name: 'Eat & Drink', name_nl: 'Eten & Drinken', is_active: true, sort_order: 2, description_nl: 'Lekker & dichtbij.', description_en: 'Tasty & nearby.' },
  { id: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', name: 'Experiences', name_nl: 'Ervaringen', is_active: true, sort_order: 3, description_nl: 'Iets leuks beleven.', description_en: 'Something fun to do.' },
  { id: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8', name: 'Services & Care', name_nl: 'Diensten & Zorg', is_active: true, sort_order: 4, description_nl: 'Van praktisch tot ontspannen.', description_en: 'From practical to relaxing.' },
];
const browser = await chromium.launch();
async function open({ width, locale, rows }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json(rows);
    if (url.pathname === '/api/categories') return json(CATS);
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}

for (const locale of ['nl', 'en']) {
  for (const width of [375, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    {
      const { ctx, page, errs } = await open({ width, locale, rows: ROWS });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
      await page.getByTestId('home-carousel-seasonal').waitFor({ timeout: 20000 }).catch(() => {});
      const sea = page.getByTestId('home-carousel-seasonal'); const eve = page.getByTestId('home-carousel-evergreen');
      ok(await sea.count() === 1 && await eve.count() === 1, `${tag} exactly two carousels`);
      ok((await sea.locator('h2').innerText()).includes(ROWS.seasonal.title[locale]) && (await sea.innerText()).includes(ROWS.seasonal.subtitle[locale]), `${tag} seasonal heading + subtitle are live text`);
      ok((await eve.locator('h2').innerText()).includes(ROWS.evergreen.title[locale]), `${tag} evergreen heading`);
      ok(await sea.getByTestId('home-carousel-card').count() === 4 && await eve.getByTestId('home-carousel-card').count() === 2, `${tag} Admin's Gifts in each row`);
      ok((await sea.getByTestId('home-carousel-card').first().innerText()).includes('Diner voor twee'), `${tag} Admin order kept`);
      ok(await sea.getByTestId('home-carousel-background').count() === 1, `${tag} Christmas background`);
      ok(await sea.getByTestId('home-carousel-see-all').getAttribute('href') === '/give/occasions/kerst' && (await sea.getByTestId('home-carousel-see-all').innerText()).includes(locale === 'nl' ? 'Bekijk alles' : 'See all'), `${tag} seasonal "Bekijk alles"`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal page scroll`);
      const links = await page.getByTestId('home-why-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(JSON.stringify(links) === JSON.stringify(['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']), `${tag} why cards link to the brand pages (${links})`);
      ok(await page.getByTestId('home-impact').locator('a').count() === 0, `${tag} Local impact stays non-clickable`);
      // client 24 Nov 2026 "Homepage category colours": Discover's own soft tints + matching arrow buttons, 2 x 2 kept on phones
      const cards = await page.getByTestId('home-category-card').evaluateAll((els) => els.map((e) => ({ cat: e.dataset.category, bg: getComputedStyle(e).backgroundColor, arrow: getComputedStyle(e.querySelector('[data-testid=home-category-arrow]')).backgroundColor, x: Math.round(e.getBoundingClientRect().x) })));
      const WANT = { shops: 'rgb(253, 236, 236)', eat_drink: 'rgb(231, 244, 236)', experiences: 'rgb(255, 240, 227)', services_care: 'rgb(230, 241, 249)' };
      const ARROW = { shops: 'rgb(248, 211, 211)', eat_drink: 'rgb(205, 232, 216)', experiences: 'rgb(255, 220, 190)', services_care: 'rgb(203, 225, 241)' };
      ok(cards.length === 4 && cards.every((c) => WANT[c.cat] === c.bg), `${tag} category cards in Discover colours (${JSON.stringify(cards.map((c) => [c.cat, c.bg]))})`);
      ok(cards.every((c) => ARROW[c.cat] === c.arrow), `${tag} arrow buttons match the category`);
      if (width < 1024) ok(new Set(cards.map((c) => c.x)).size === 2, `${tag} 2 x 2 layout kept`);
      if (width !== 1280) await page.screenshot({ path: `${SHOTS}/home-${width}-${locale}.png` });
      else await page.screenshot({ path: `${SHOTS}/home-desktop-${locale}.png` });
      if (width === 390) { await page.getByTestId('home-category-card').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/home-categories-${locale}.png` }); }
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    {
      const { ctx, page } = await open({ width, locale, rows: { seasonal: null, evergreen: { ...ROWS.evergreen, gifts: [] } } });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
      await page.getByTestId('home-why').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('home-carousel-seasonal').count() === 0 && await page.getByTestId('home-carousel-evergreen').count() === 0, `${tag} empty rows are hidden`);
      await ctx.close();
    }
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
