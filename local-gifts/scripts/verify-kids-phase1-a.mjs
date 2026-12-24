// LocalGifts for Kids, phase 1 screens P01 Home, P02 Discover (+ Stories), P06 Gift page, P07 Store page, NL + EN, phone + desktop.
// Kids Home: hero, "Help mij kiezen" sheet, intent routes (Discover filters / Give), occasion tiles, evergreen Kids Gifts.
// Kids Discover: Stories row, CADEAUS / PLEKKEN, links stay in /kids, no LG Card, Kids heading, every request world=kids.
// Kids Gift: verified age / supervision, Kids actions (wish -> sign-in back to the Kids page, surprise sheet: save for later on the
// device, continue with an adult -> regular checkout), related Kids Gifts, no share, friendly not-found on a 404.
// Kids Store: projection renders (Gifts / Over only, no rating / reviews / route link), not-found on a 404.
// Regular /discover, /gift/:id, /place/:id still look regular. API mocked (page.route), nothing touches a real backend.
//   APP=http://localhost:3161 node scripts/verify-kids-phase1-a.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3161';
const SHOTS = process.env.SHOTS || '/tmp/kids-phase1-a-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const AREA = '11111111-1111-4111-8111-111111111111';
const LOC = { id: '33333333-3333-4333-8333-333333333333', name: 'Atelier Klein', active: true, city: { name: 'Haarlem' } };
const LOC2 = { id: '33333333-3333-4333-8333-333333333334', name: 'Wijnbar Rood', active: true, city: { name: 'Haarlem' } };
const gift = (id, nl, en, extra = {}) => ({
  id, type: 'offer', status: 'published', category: 'experiences', title_nl: nl, title_en: en, price_cents: 1450, value_cents: null,
  description_nl: 'Een vrolijke workshop.', description_en: 'A happy workshop.', location: LOC, location_id: LOC.id, images: [], validity_days: 730, ...extra,
});
const G1 = gift('22222222-2222-4222-8222-222222222221', 'Schilder je eigen mok', 'Paint your own mug', { kids: { min_age: 5, max_age: null, supervision: 'required' } });
const G2 = gift('22222222-2222-4222-8222-222222222222', 'Speelparadijs', 'Play paradise');
const REG = gift('22222222-2222-4222-8222-222222222229', 'Wijnproeverij', 'Wine tasting', { location: LOC2, location_id: LOC2.id, category: 'eat_drink' });
const KIDS_IDS = new Set([G1.id, G2.id]);
const PLACE = { id: LOC.id, name: LOC.name, city: { name: 'Haarlem' }, images: [], category: 'experiences', rating_average: 4.6, rating_count: 12 };
const PLACE2 = { id: LOC2.id, name: LOC2.name, city: { name: 'Haarlem' }, images: [], category: 'eat_drink', rating_average: 4.2, rating_count: 3 };
const LOCATION_FULL = {
  ...PLACE, address: 'Grote Markt 1', coordinates: { lat: 52.38, lng: 4.64 }, description_nl: 'Creatief atelier.', description_en: 'Creative studio.',
  gifts: [G1, G2, REG], reviews: [{ id: 'r1', overall_rating: 5, comment: 'Top', submitted_at: '2026-12-01' }], contact: { phone: '023 123 4567' }, website: 'https://example.org',
};
const LOCATION_KIDS = { id: LOC.id, name: LOC.name, city: { name: 'Haarlem' }, address: 'Grote Markt 1', coordinates: { lat: 52.38, lng: 4.64 }, description_nl: 'Creatief atelier.', description_en: 'Creative studio.', images: [], gifts: [G1, G2], world: 'kids' };
const THEMES = {
  area: { id: AREA, name: 'Regio Haarlem' },
  themes: [1, 2].map((n) => ({
    id: `t${n}`, slug: `thema-${n}`, name: { nl: `Thema ${n}`, en: `Theme ${n}` }, category: 'experiences', cover_url: '/kids/hero-placeholder.jpg',
    posts: [{ id: `p${n}`, gift_id: G1.id, photo_url: '/kids/hero-placeholder.jpg', headline: { nl: 'Kijk', en: 'Look' }, description: { nl: '', en: '' }, business: { name: LOC.name } }],
  })),
};
const OCCASIONS = [{ key: 'moederdag', title: { nl: 'Moederdag', en: "Mother's Day" }, tile_label: { nl: 'Moederdag', en: "Mother's Day" }, tile_image_url: '/kids/hero-placeholder.jpg', countdown_days: 12 }];
const REGIONS = [{ id: AREA, slug: 'haarlem-coast', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem region', active: true, lat: 52.38, lng: 4.64, places: [] }];

const browser = await chromium.launch();
async function open({ width, locale }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  const seen = []; // [path, search] of every API request
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    seen.push({ path: url.pathname, params: url.searchParams, page: req.headers().referer || '' });
    const kids = url.searchParams.get('world') === 'kids';
    const p = url.pathname;
    if (p === '/api/lg/kids/status') return json({ enabled: true, region_live: true, live_area_ids: [AREA] });
    if (p === '/api/lg/gifts') return json(kids ? { gifts: [G1, G2], page: 1, limit: 20, total: 2 } : { gifts: [REG, G1], page: 1, limit: 20, total: 2 });
    const gm = p.match(/^\/api\/lg\/gifts\/([^/]+)$/);
    if (gm) {
      const all = [G1, G2, REG].find((g) => g.id === gm[1]);
      if (!all || (kids && !KIDS_IDS.has(all.id))) return json({ error: 'Gift not found' }, 404);
      return json(all);
    }
    if (p === '/api/lg/places') return json(kids ? { places: [PLACE], page: 1, limit: 20, total: 1 } : { places: [PLACE, PLACE2], page: 1, limit: 20, total: 2 });
    const lm = p.match(/^\/api\/lg\/locations\/([^/]+)$/);
    if (lm) {
      if (lm[1] !== LOC.id) return json({ error: 'Location not found' }, 404);
      return json(kids ? LOCATION_KIDS : LOCATION_FULL);
    }
    if (p === '/api/lg/discover/themes') return json(kids ? THEMES : { area: null, themes: [] });
    if (p === '/api/lg/occasion-pages') return json({ occasions: kids ? OCCASIONS : [] });
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/regions') return json({ regions: REGIONS });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') return json({}, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, seen };
}
const go = (page, path) => page.goto(`${APP}${path}`, { waitUntil: 'networkidle', timeout: 120000 });
const world = (page) => page.evaluate(() => document.querySelector('[data-world]')?.dataset.world ?? null);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const hrefOf = (loc) => loc.first().getAttribute('href');
const wait = (loc) => loc.first().waitFor({ timeout: 20000 }).catch(() => {});

for (const locale of ['nl', 'en']) {
  const L = (nl, en) => (locale === 'nl' ? nl : en);
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const phone = width < 1024;

    // ── P01 Kids Home ──
    {
      const { ctx, page, errs, seen } = await open({ width, locale });
      await go(page, '/kids');
      await wait(page.getByTestId('kids-home'));
      ok(await page.getByTestId('kids-hero').isVisible(), `${tag} home: hero`);
      ok((await hrefOf(page.getByTestId('kids-discover'))) === '/kids/discover', `${tag} home: Start exploring -> /kids/discover`);
      ok((await page.getByTestId('kids-help').textContent())?.includes(L('Help mij kiezen', 'Help me choose')), `${tag} home: help button copy`);
      ok(await page.getByTestId('kids-intents').isVisible(), `${tag} home: intent tiles row`);
      ok((await page.getByTestId('kids-intents').locator('button').count()) === 6, `${tag} home: six intents`);
      await wait(page.getByTestId('kids-occasions'));
      ok(await page.getByTestId('kids-occasions').isVisible(), `${tag} home: occasion carousel shown`);
      ok((await page.getByTestId('kids-occasions').textContent())?.includes(L('Dagen om naar uit te kijken', 'Days to look forward to')), `${tag} home: occasion heading`);
      ok((await hrefOf(page.getByTestId('kids-occasion-moederdag'))) === '/kids/give/occasions/moederdag', `${tag} home: occasion tile -> Kids occasion page`);
      ok(seen.some((r) => r.path === '/api/lg/occasion-pages' && r.params.get('world') === 'kids'), `${tag} home: occasion pages requested with world=kids`);
      await wait(page.getByTestId('kids-gift-grid'));
      ok((await hrefOf(page.getByTestId('kids-gift-grid').locator('a'))) === `/kids/gift/${G1.id}`, `${tag} home: evergreen card -> Kids Gift page`);
      ok((await page.getByTestId('kids-gifts').textContent())?.includes(L('Leuke dingen dichtbij', 'Fun things nearby')), `${tag} home: evergreen heading`);
      ok(!(await page.getByTestId('kids-seasonal').count()), `${tag} home: empty seasonal row hidden`);
      ok(await noHScroll(page), `${tag} home: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/home-${locale}-${width}.png`, fullPage: true });
      // help sheet -> eat -> Discover with the food category
      await page.getByTestId('kids-help').click();
      await wait(page.getByTestId('kids-intent-sheet'));
      ok(await page.getByTestId('kids-intent-sheet').isVisible(), `${tag} home: intent sheet opens`);
      ok((await page.getByTestId('kids-intent-sheet').textContent())?.includes(L('Waar heb jij zin in?', 'What sounds fun to you?')), `${tag} home: sheet title`);
      ok(await page.getByTestId('kids-intent-sheet').evaluate((el) => el.classList.contains('theme-kids')), `${tag} home: sheet in Kids theme`);
      await page.screenshot({ path: `${SHOTS}/home-sheet-${locale}-${width}.png` });
      await page.getByTestId('kids-intent-sheet-options').getByTestId('kids-intent-eat').click();
      await page.waitForURL('**/kids/discover**', { timeout: 20000 }).catch(() => {});
      const u = new URL(page.url());
      ok(u.pathname === '/kids/discover' && u.searchParams.get('category') === 'eat_drink', `${tag} home: eat -> /kids/discover?category=eat_drink (${page.url()})`);
      await page.waitForTimeout(800);
      ok(seen.some((r) => r.path === '/api/lg/gifts' && r.params.get('world') === 'kids' && r.params.get('category') === 'eat_drink'), `${tag} home: Discover requests eat_drink in world=kids`);
      // tile: surprise -> Kids Give
      await go(page, '/kids');
      await wait(page.getByTestId('kids-intent-give'));
      await page.getByTestId('kids-intents').getByTestId('kids-intent-give').click();
      await page.waitForURL('**/kids/give', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/kids/give', `${tag} home: surprise -> /kids/give`);
      // inspire -> Discover without filters
      await go(page, '/kids');
      await wait(page.getByTestId('kids-intent-inspire'));
      await page.getByTestId('kids-intents').getByTestId('kids-intent-inspire').click();
      await page.waitForURL('**/kids/discover**', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/kids/discover' && !new URL(page.url()).searchParams.get('category'), `${tag} home: inspire -> unfiltered Kids Discover`);
      ok(!errs.length, `${tag} home: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P02 Kids Discover (+ Stories, Places) ──
    {
      const { ctx, page, errs, seen } = await open({ width, locale });
      await go(page, '/kids/discover');
      await wait(page.getByTestId('discover-page'));
      ok((await world(page)) === 'kids', `${tag} discover: Kids world`);
      await wait(page.getByTestId('discover-themes'));
      ok((await page.getByTestId('discover-theme-item').count()) === 2, `${tag} discover: Stories row from the Kids themes`);
      ok((await hrefOf(page.getByTestId('discover-theme-title'))) === '/kids/collections/thema-1', `${tag} discover: story title -> Kids collection`);
      const tabs = page.locator('[aria-label="Discover"] a');
      ok((await tabs.count()) === 2, `${tag} discover: two tabs, no LG Card`);
      ok((await tabs.nth(0).textContent())?.trim() === L('CADEAUS', 'GIFTS') && (await tabs.nth(1).textContent())?.trim() === L('PLEKKEN', 'PLACES'), `${tag} discover: Kids tab copy`);
      ok((await tabs.nth(1).getAttribute('href')) === '/kids/discover/places', `${tag} discover: Places tab stays in Kids`);
      ok((await page.locator('a[href="/kids/discover/search"]').count()) === 1, `${tag} discover: search stays in Kids`);
      ok((await page.locator('a[href="/kids/discover/search"]').textContent())?.includes(L('Zoek cadeautjes of plekjes', 'Search for gifts or places')), `${tag} discover: Kids search copy`);
      ok((await hrefOf(page.getByTestId('discover-filters'))) === '/kids/discover/filters', `${tag} discover: filters stay in Kids`);
      await wait(page.getByTestId('discover-recommended'));
      ok((await page.getByTestId('discover-recommended').textContent())?.includes(L('Leuk om te ontdekken', 'Fun things to discover')), `${tag} discover: Kids heading`);
      ok((await hrefOf(page.getByTestId('discover-recommended').locator('a[href*="/gift/"]'))) === `/kids/gift/${G1.id}`, `${tag} discover: card -> Kids Gift page`);
      ok(!(await page.locator('[data-testid^="choice-help"]').count()), `${tag} discover: no personal choice-help questions`);
      const catalogue = seen.filter((r) => ['/api/lg/gifts', '/api/lg/discover/themes'].includes(r.path));
      ok(catalogue.length > 0 && catalogue.every((r) => r.params.get('world') === 'kids'), `${tag} discover: every catalogue request world=kids`);
      ok(await noHScroll(page), `${tag} discover: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/discover-${locale}-${width}.png` });
      // Story viewer: its Gift button stays in Kids
      await page.getByTestId('discover-theme-circle').first().click();
      await wait(page.getByTestId('theme-viewer'));
      ok((await hrefOf(page.getByTestId('theme-post-cta'))) === `/kids/gift/${G1.id}`, `${tag} discover: story Gift button -> Kids Gift page`);
      ok((await page.getByTestId('theme-post-cta').textContent())?.includes(L('Bekijk dit', 'Take a look')), `${tag} discover: story Kids CTA copy`);
      await page.keyboard.press('Escape');
      // Places tab
      await go(page, '/kids/discover/places');
      await wait(page.locator('a[href^="/kids/place/"]'));
      ok((await page.locator('a[href^="/kids/place/"]').count()) === 1, `${tag} discover places: Kids place card -> Kids Store page`);
      ok(seen.some((r) => r.path === '/api/lg/places' && r.params.get('world') === 'kids'), `${tag} discover places: world=kids`);
      await page.screenshot({ path: `${SHOTS}/discover-places-${locale}-${width}.png` });
      ok(!errs.length, `${tag} discover: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P06 Kids Gift page ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, `/kids/gift/${G1.id}`);
      await wait(page.getByTestId('gift-page'));
      ok(await page.getByTestId('kids-gift-age').isVisible(), `${tag} gift: verified age shown`);
      ok((await page.getByTestId('kids-gift-age').textContent())?.includes(L('Vanaf 5 jaar', 'Ages 5 and up')), `${tag} gift: age copy`);
      ok((await page.getByTestId('kids-gift-supervision').textContent())?.includes(L('Samen met een volwassene', 'With an adult')), `${tag} gift: supervision copy`);
      const bar = page.getByTestId(phone ? 'gift-cta' : 'gift-cta-desktop');
      ok(await bar.getByTestId('kids-gift-wish').isVisible(), `${tag} gift: wish button visible`);
      ok((await bar.getByTestId('kids-gift-wish').textContent())?.includes(L('Dit wil ik graag!', "I'd love this!")), `${tag} gift: wish copy`);
      ok((await bar.getByTestId('kids-gift-surprise').textContent())?.includes(L('Iemand hiermee verrassen', 'Surprise someone with this')), `${tag} gift: surprise copy`);
      ok(!(await page.getByTestId('gift-cta-self').count()) && !(await page.getByTestId('gift-cta-give').count()), `${tag} gift: regular purchase pair replaced`);
      ok(!(await page.getByTestId('gift-service-total').count()), `${tag} gift: no service total in Kids bar`);
      ok(!(await page.locator('button[aria-label="Share"], button[aria-label="Delen"]').count()), `${tag} gift: no share in Kids`);
      ok(!(await page.getByTestId('gift-save-icons').count()), `${tag} gift: no duplicate wish icons`);
      ok(await page.getByTestId('gift-price').isVisible(), `${tag} gift: price visible (used with an adult)`);
      ok((await hrefOf(page.getByTestId('gift-merchant').locator('a'))) === `/kids/place/${LOC.id}`, `${tag} gift: merchant -> Kids Store page`);
      await wait(page.getByTestId('kids-related'));
      ok((await hrefOf(page.getByTestId('kids-related').locator('a'))) === `/kids/gift/${G2.id}`, `${tag} gift: related Kids Gift (current one left out)`);
      ok(await page.evaluate(() => document.querySelector('[data-world]')?.classList.contains('theme-kids')), `${tag} gift: Kids theme`);
      const wishBg = await bar.getByTestId('kids-gift-wish').evaluate((el) => getComputedStyle(el).backgroundColor);
      ok(/255, 120, 0/.test(wishBg), `${tag} gift: wish button orange (${wishBg})`);
      ok(await noHScroll(page), `${tag} gift: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/gift-${locale}-${width}.png`, fullPage: true });
      // surprise sheet: save for later (device draft), then continue with an adult -> regular checkout
      await bar.getByTestId('kids-gift-surprise').click();
      await wait(page.getByTestId('kids-surprise-sheet'));
      ok((await page.getByTestId('kids-surprise-later').textContent())?.includes(L('Bewaar voor later', 'Save for later')), `${tag} gift: Save for later copy`);
      ok((await page.getByTestId('kids-surprise-adult').textContent())?.includes(L('Ga verder met een volwassene', 'Continue with an adult')), `${tag} gift: Continue with an adult copy`);
      await page.screenshot({ path: `${SHOTS}/gift-surprise-${locale}-${width}.png` });
      await page.getByTestId('kids-surprise-later').click();
      await page.waitForTimeout(300);
      const drafts = await page.evaluate(() => JSON.parse(localStorage.getItem('lg-kids-surprise-drafts') || '[]'));
      ok(drafts.length === 1 && drafts[0].gift_id === G1.id && Object.keys(drafts[0]).sort().join() === 'amount_cents,gift_id,saved_at', `${tag} gift: draft saved on the device only (${JSON.stringify(drafts)})`);
      await bar.getByTestId('kids-gift-surprise').click();
      await wait(page.getByTestId('kids-surprise-adult'));
      await page.getByTestId('kids-surprise-adult').click();
      await page.waitForURL('**/checkout/**', { timeout: 20000 }).catch(() => {});
      const cu = new URL(page.url());
      ok(cu.pathname === `/checkout/${G1.id}/personalise/now` && cu.searchParams.get('flow') === 'editor', `${tag} gift: adult -> regular checkout (${page.url()})`);
      // wish as a guest -> sign in, back to the Kids page
      await go(page, `/kids/gift/${G1.id}`);
      await wait(bar.getByTestId('kids-gift-wish'));
      await bar.getByTestId('kids-gift-wish').click();
      // phase 2 (brief 1.2): a guest first sees "Wil je dit bewaren?", then signs in
      await wait(page.getByTestId('kids-save-sign-in'));
      await page.getByTestId('kids-save-sign-in').click();
      await page.waitForURL('**/sign-in**', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).searchParams.get('next') === `/kids/gift/${G1.id}`, `${tag} gift: wish as guest -> sign-in back to Kids (${page.url()})`);
      // not in the Kids catalogue -> friendly not-found
      await go(page, `/kids/gift/${REG.id}`);
      await wait(page.getByTestId('kids-gift-not-found'));
      ok(await page.getByTestId('kids-gift-not-found').isVisible(), `${tag} gift: 404 shows Kids not-found`);
      ok((await page.getByTestId('kids-gift-not-found').textContent())?.includes(L('We kunnen dit niet meer vinden.', "We can't find this anymore.")), `${tag} gift: not-found copy`);
      ok((await hrefOf(page.getByTestId('kids-gift-not-found-alternatives'))) === '/kids/discover', `${tag} gift: not-found -> Kids Discover`);
      await page.screenshot({ path: `${SHOTS}/gift-404-${locale}-${width}.png` });
      ok(!errs.length, `${tag} gift: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P07 Kids Store page ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, `/kids/place/${LOC.id}`);
      await wait(page.getByTestId('place-page'));
      const tabs = page.getByRole('tab');
      ok((await tabs.count()) === 2, `${tag} store: two tabs`);
      ok((await tabs.nth(0).textContent())?.includes('Gifts') && (await tabs.nth(1).textContent())?.includes(L('Over', 'About')), `${tag} store: Gifts / Over`);
      ok((await tabs.nth(0).getAttribute('aria-selected')) === 'true', `${tag} store: opens on Gifts`);
      ok((await page.locator(`a[href="/kids/gift/${G1.id}"]`).count()) >= 1, `${tag} store: Kids Gift links`);
      ok(!(await page.locator(`a[href*="${REG.id}"]`).count()), `${tag} store: no non-Kids Gift`);
      ok(!(await page.getByTestId('place-rating').count()) && !(await page.getByTestId('place-google-rating').count()), `${tag} store: no rating`);
      ok(!(await page.locator('button[aria-label="Share"], button[aria-label="Delen"]').count()), `${tag} store: no share`);
      ok((await page.getByTestId('place-favorite').getAttribute('aria-label')) === L('Bewaar dit plekje', 'Save this place'), `${tag} store: Kids favourite label`);
      await tabs.nth(1).click();
      await wait(page.getByTestId('place-panels'));
      await page.locator('#place-panel-practical, [id^="place-panel-practical"]').first().click().catch(() => {});
      await page.getByRole('button', { name: L('Praktische informatie', 'Practical information') }).first().click().catch(() => {});
      await page.waitForTimeout(400);
      ok(!(await page.getByTestId('place-route').count()), `${tag} store: no external route link`);
      ok(!(await page.getByTestId('place-copy-address').count()), `${tag} store: no copy address`);
      ok(await noHScroll(page), `${tag} store: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/store-${locale}-${width}.png`, fullPage: true });
      await go(page, `/kids/place/${LOC2.id}`);
      await wait(page.getByTestId('kids-place-not-found'));
      ok(await page.getByTestId('kids-place-not-found').isVisible(), `${tag} store: 404 shows Kids not-found`);
      ok((await hrefOf(page.getByTestId('kids-place-not-found-alternatives'))) === '/kids/discover/places', `${tag} store: not-found -> Kids Places`);
      ok(!errs.length, `${tag} store: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── Regular world unchanged ──
    {
      const { ctx, page, errs, seen } = await open({ width, locale });
      await go(page, '/discover');
      await wait(page.getByTestId('discover-page'));
      ok((await world(page)) === 'regular', `${tag} regular discover: regular world`);
      const tabs = page.locator('[aria-label="Discover"] a');
      ok((await tabs.nth(0).textContent())?.trim() === L('Cadeaus', 'Gifts'), `${tag} regular discover: regular tab copy`);
      ok((await tabs.nth(1).getAttribute('href')) === '/discover/places', `${tag} regular discover: regular Places link`);
      ok(!(await page.getByTestId('discover-themes').count()), `${tag} regular discover: regular themes (none in mock)`);
      await wait(page.locator('a[href^="/gift/"]'));
      ok((await page.locator('a[href^="/gift/"]').count()) >= 1 && !(await page.locator('a[href^="/kids/"]').count()), `${tag} regular discover: regular links only`);
      ok(seen.filter((r) => r.path === '/api/lg/gifts').every((r) => !r.params.get('world')), `${tag} regular discover: no world=kids`);
      await go(page, `/gift/${REG.id}`);
      await wait(page.getByTestId('gift-page'));
      const bar = page.getByTestId(phone ? 'gift-cta' : 'gift-cta-desktop');
      ok(await bar.getByTestId('gift-cta-self').isVisible() && await bar.getByTestId('gift-cta-give').isVisible(), `${tag} regular gift: purchase pair`);
      ok(!(await page.getByTestId('kids-gift-actions').count()) && !(await page.getByTestId('kids-related').count()), `${tag} regular gift: no Kids actions`);
      ok(await page.getByTestId('gift-save-icons').isVisible(), `${tag} regular gift: save icons kept`);
      const bg = await bar.getByTestId('gift-cta-give').evaluate((el) => getComputedStyle(el).backgroundColor);
      ok(!/255, 120, 0/.test(bg), `${tag} regular gift: red, not orange (${bg})`);
      await go(page, `/gift/${G1.id}`);
      await wait(page.getByTestId('gift-page'));
      ok(!(await page.getByTestId('kids-gift-facts').count()), `${tag} regular gift: no Kids facts`);
      await go(page, `/place/${LOC.id}`);
      await wait(page.getByTestId('place-page'));
      ok((await page.getByRole('tab').count()) === 4, `${tag} regular store: four tabs`);
      ok(await page.getByTestId('place-rating').isVisible(), `${tag} regular store: rating kept`);
      ok((await page.locator(`a[href="/gift/${REG.id}"]`).count()) >= 1, `${tag} regular store: all Gifts, regular links`);
      await page.screenshot({ path: `${SHOTS}/regular-store-${locale}-${width}.png` });
      ok(!errs.length, `${tag} regular: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
if (fail) { console.log(fails.join('\n')); process.exit(1); }
