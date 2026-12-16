// #37 (client 24 Nov 2026): two Admin-curated Home carousels (seasonal with background + evergreen), hidden when empty; homepage
// "why" cards open the three brand pages; the header place pill (#36). API mocked in the browser.   APP=http://localhost:3100 node scripts/verify-37-home-carousels.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/37-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const gift = (id, title, type, price) => ({ id, type, title_nl: title, title_en: title, price_cents: price, value_cents: type === 'value' ? price : null, image_url: null, images: [], location: { id: 'l1', name: 'Restaurant De Kolk', city: { name: 'Haarlem' } }, availability_state: 'live', is_available: true });
// Homepage 6 blocks V3 (client 30 Nov 2026), English copy, word for word: label, title, body, CTA
const WHY_EN = [
  ['THE CONCEPT', 'So much to discover. So close to home.', 'Discover unique Gifts and hidden gems. Buy directly from local businesses, with the convenience of secure online shopping.', 'Discover LocalGifts'],
  ['FOR EVERY MOMENT', 'Every day is a reason to give.', 'A wonderful experience, a well-deserved treat or something to look forward to together. For someone else or yourself.', 'Explore the possibilities'],
  ['MAKE SOMEONE’S DAY', 'Given in minutes. Kept forever.', 'Surprise someone with a unique Gift Reveal. Personalise it with a card or video and send it whenever you like.', 'Experience the surprise'],
];
const POPULAR = { gifts: [{ ...gift('p1', 'Populair cadeau', 'offer', 3000), location: { id: 'l2', name: 'Zaak', city: { name: 'Haarlem' } } }] };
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
async function open({ width, locale, rows, place = 'Haarlem' }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json(rows);
    if (url.pathname === '/api/categories') return json(CATS);
    // the header place pill (#36): same shape as GET /api/lg/reference-location; null = the lookup fails
    if (url.pathname === '/api/lg/reference-location') return place === null ? json({ error: 'Internal server error' }, 500) : json({ label: place, lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/lg/gifts') return json(POPULAR);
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
      // client 3 Dec 2026: both rows sit directly below "How LocalGifts works" and above the Help me choose banner, seasonal first
      const pos = await page.evaluate(() => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        return { howBeforeSea: after(q('home-how'), q('home-carousel-seasonal')), seaBeforeEve: after(q('home-carousel-seasonal'), q('home-carousel-evergreen')), eveBeforeHelp: after(q('home-carousel-evergreen'), q('home-assistant')) };
      });
      ok(pos.howBeforeSea && pos.seaBeforeEve && pos.eveBeforeHelp, `${tag} carousels between "How it works" and "Need help?" (${JSON.stringify(pos)})`);
      // 25 Nov 2026: exactly two Gift rows, so the Featured row is not shown next to them
      ok(await page.getByTestId('home-featured').count() === 0, `${tag} no Featured row`);
      // mockup p.4 density: full name, business only (no city), price; three cards across a phone
      const card0 = sea.getByTestId('home-carousel-card').first();
      ok((await card0.getByTestId('home-carousel-card-business').innerText()).trim() === 'Restaurant De Kolk', `${tag} card shows the business only (no "· city")`);
      ok(await card0.getByTestId('home-carousel-card-title').evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1), `${tag} card name shown in full`);
      ok((await card0.getByTestId('home-carousel-card-price').innerText()).includes('75'), `${tag} card price`);
      const gap = await card0.evaluate((c) => c.querySelector('[data-testid=home-carousel-card-price]').getBoundingClientRect().top - c.querySelector('[data-testid=home-carousel-card-business]').getBoundingClientRect().bottom);
      ok(gap < 8, `${tag} price right under the business (gap ${Math.round(gap)} px)`);
      if (width < 640) {
        const rights = await sea.getByTestId('home-carousel-card').evaluateAll((els) => els.slice(0, 3).map((e) => e.getBoundingClientRect().right));
        ok(rights[2] <= width + 1, `${tag} three cards across (3rd ends at ${Math.round(rights[2])})`);
      }
      // headings: "Bekijk alles" sits on the heading line, not below the subtitle
      for (const row of [sea, eve]) {
        const [h, a] = await Promise.all([row.locator('h2').boundingBox(), row.getByTestId('home-carousel-see-all').boundingBox()]);
        ok(a.y + a.height / 2 >= h.y - 2 && a.y + a.height / 2 <= h.y + h.height + 2, `${tag} ${await row.getAttribute('data-testid')} "see all" on the heading line`);
      }
      const eveLines = await eve.locator('h2 span').evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
      if (width >= 390) ok(eveLines === 1, `${tag} evergreen heading on one line (${eveLines})`);
      ok(await sea.getByTestId('home-carousel-background').count() === 1, `${tag} Christmas background`);
      ok(await sea.getByTestId('home-carousel-see-all').getAttribute('href') === '/give/occasions/kerst' && (await sea.getByTestId('home-carousel-see-all').innerText()).includes(locale === 'nl' ? 'Bekijk alles' : 'See all'), `${tag} seasonal "Bekijk alles"`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal page scroll`);
      const links = await page.getByTestId('home-why-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(JSON.stringify(links) === JSON.stringify(['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']), `${tag} why cards link to the brand pages (${links})`);
      ok(await page.getByTestId('home-impact').locator('a').count() === 0, `${tag} Local impact stays non-clickable`);
      // client 24 Nov 2026 "Homepage category colours": Discover's own soft tints + matching arrow buttons, 2 x 2 kept on phones
      // 25 Nov 2026: colours sampled from the client's PDF (LocalGifts_Home_Category_Colours.pdf): card, illustration panel, arrow
      // button per category; navy chevrons on all four; the name on one line at 390 px.
      const cards = await page.getByTestId('home-category-card').evaluateAll((els) => els.map((e) => {
        const name = e.querySelector('[data-testid=home-category-name]');
        const arrow = e.querySelector('[data-testid=home-category-arrow]');
        return { cat: e.dataset.category, bg: getComputedStyle(e).backgroundColor, panel: getComputedStyle(e.firstElementChild).backgroundColor, arrow: getComputedStyle(arrow).backgroundColor, chevron: getComputedStyle(arrow).color, navy: getComputedStyle(name).color, nameLines: Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)), x: Math.round(e.getBoundingClientRect().x) };
      }));
      const WANT = { shops: 'rgb(252, 237, 237)', eat_drink: 'rgb(238, 249, 238)', experiences: 'rgb(254, 242, 226)', services_care: 'rgb(235, 245, 254)' };
      const PANEL = { shops: 'rgb(254, 243, 243)', eat_drink: 'rgb(244, 251, 244)', experiences: 'rgb(254, 246, 236)', services_care: 'rgb(242, 249, 254)' };
      const ARROW = { shops: 'rgb(252, 208, 211)', eat_drink: 'rgb(215, 243, 219)', experiences: 'rgb(254, 222, 179)', services_care: 'rgb(201, 234, 253)' };
      ok(cards.length === 4 && cards.every((c) => WANT[c.cat] === c.bg), `${tag} category cards in the mockup colours (${JSON.stringify(cards.map((c) => [c.cat, c.bg]))})`);
      ok(cards.every((c) => PANEL[c.cat] === c.panel), `${tag} illustration panels in the mockup colours (${JSON.stringify(cards.map((c) => c.panel))})`);
      ok(cards.every((c) => ARROW[c.cat] === c.arrow), `${tag} arrow buttons match the category`);
      ok(cards.every((c) => c.chevron === c.navy), `${tag} arrow chevrons navy on all four`);
      if (width >= 375) ok(cards.every((c) => c.nameLines === 1), `${tag} category names on one line (${cards.map((c) => c.nameLines)})`);
      ok(await page.locator('[data-testid=home-category-illustration][data-category=services_care] path').count() > 0, `${tag} services illustration drawn`);
      if (locale === 'en') {
        const why = await page.getByTestId('home-why-card').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('p, h3, a')].map((x) => x.innerText.trim())));
        ok(JSON.stringify(why) === JSON.stringify(WHY_EN), `${tag} EN why cards = Homepage V3 English copy (${JSON.stringify(why)})`);
      }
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
      // 30 Nov 2026 (Additional tasks #1): the Featured row is gone; both rows empty = no Gift row and no placeholder at all
      await page.waitForTimeout(1500);
      ok(await page.getByTestId('home-featured').count() === 0 && await page.getByTestId('home-carousels').count() === 0, `${tag} both rows empty -> no Featured fallback, no empty section`);
      await ctx.close();
    }
  }
}
// #36 header pill: the whole place name, pin and arrow visible at 320-430 px, nothing overlapping the logo / calendar / menu (30 Nov order),
// logo not smaller than the 30 Nov sizing (26% / 28% / 30% of the width); no place yet = a neutral "Locatie" / "Location", never "…".
{
  // 30 Nov header refinement (TopNav.jsx): logo 26% of the width below 340 px, 28% below 390 px, 30% (max 117 px) from 390 px
  const LOGO_MIN = (w) => Math.floor(0.225 * Math.min(117, w * (w < 340 ? 0.26 : w < 390 ? 0.28 : 0.3))); // official logo pack (14 Dec): artwork is ~0.229 high per px of width
  for (const locale of ['nl', 'en']) {
    for (const place of ['Haarlem', 'Bloemendaal', 'Heemstede', 'Amsterdam', "'s-Hertogenbosch", 'Zandvoort', null]) {
      const { ctx, page, errs } = await open({ width: 320, locale, rows: { seasonal: null, evergreen: null }, place });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
      // the reference place arrives after the first paint ("Locatie" until then)
      if (place) await page.waitForFunction((p) => document.querySelector('[data-testid=nav-location-label]')?.textContent === p, place, { timeout: 20000 }).catch(() => {});
      for (const width of [320, 330, 340, 350, 360, 375, 390, 414, 430]) {
        await page.setViewportSize({ width, height: 860 }); await page.waitForTimeout(150);
        const r = await page.evaluate(() => {
          const box = (el) => el?.getBoundingClientRect();
          const h = document.querySelector('header'); const label = h.querySelector('[data-testid=nav-location-label]'); const pill = box(h.querySelector('[data-testid=nav-location-pill]'));
          const logo = box(h.querySelector('[data-testid=nav-logo] img, [data-testid=nav-logo] svg')); const menu = box(h.querySelector('[data-testid=nav-menu]')); const cal = box(h.querySelector('[data-testid=nav-calendar]'));
          const svgs = [...h.querySelectorAll('[data-testid=nav-location-pill] svg')].map(box);
          return { text: label.textContent, whole: label.scrollWidth <= label.clientWidth, font: parseFloat(getComputedStyle(label).fontSize), order: logo.right <= pill.left && pill.right <= cal.left && cal.right <= menu.left, inside: pill.right <= innerWidth - 8 && svgs.length >= 1 && svgs.every((b) => b.left >= pill.left && b.right <= pill.right), logoH: Math.round(logo.height) };
        });
        const want = place ?? (locale === 'nl' ? 'Locatie' : 'Location');
        const tag = `${locale} ${width}px header "${want}"`;
        // 30 Nov header (logo | location pill | calendar | menu; the Light/Dark toggle moved into the menu): every name, including
        // 's-Hertogenbosch, stays whole from 320 px (the font may step down to 10px).
        const longNarrow = false;
        ok(r.text === want && (r.whole || longNarrow), `${tag}: name shown whole (${r.text}, ${r.font}px)`);
        ok(r.font >= (place === "'s-Hertogenbosch" ? 10 : 11), `${tag}: font not below ${place === "'s-Hertogenbosch" ? 10 : 11}px (${r.font})`);
        ok(r.order && r.inside, `${tag}: pin, name, arrow and border inside the screen, no overlap`);
        ok(r.logoH >= LOGO_MIN(width), `${tag}: logo not smaller than before (${r.logoH}px)`);
        if (place === 'Bloemendaal' || place === "'s-Hertogenbosch" || place === null) if (width === 320 || width === 390) await page.locator('header').first().screenshot({ path: `${SHOTS}/header-${locale}-${width}-${(place ?? 'none').replace(/\W/g, '')}.png` });
      }
      ok(errs.length === 0, `${locale} header "${place}": no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
