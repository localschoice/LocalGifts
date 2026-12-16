// LocalGifts for Kids, Phase 0 (customer side): the "for kids." entry under the logo on regular Home only while Kids is on and the
// region is live; Kids Home (orange theme, Kids logo to /kids, hero, approved Kids Gifts from world=kids, exit to Home); the
// "not available" state when off; regular Home keeps red; no overlap in the header at 320 / 390 / 1280; NL + EN. API mocked.
//   APP=http://localhost:3150 node scripts/verify-kids-phase0.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3150';
const SHOTS = process.env.SHOTS || '/tmp/kids-phase0-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const AREA = '11111111-1111-4111-8111-111111111111';
const GIFT = {
  id: '22222222-2222-4222-8222-222222222222', type: 'offer', status: 'published', title_nl: 'Schilder je eigen mok', title_en: 'Paint your own mug',
  price_cents: 1450, value_cents: null, location: { id: '33333333-3333-4333-8333-333333333333', name: 'Atelier Klein', active: true }, images: [],
};
const REGIONS = [{ id: AREA, slug: 'haarlem-coast', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem region', active: true, lat: 52.38, lng: 4.64, places: [] }];

const browser = await chromium.launch();
async function open({ width, locale, kids }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  const seen = { kidsGifts: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/kids/status') return json(kids);
    if (url.pathname === '/api/lg/gifts') {
      if (url.searchParams.get('world') === 'kids') { seen.kidsGifts.push(url.search); return json({ gifts: kids.region_live ? [GIFT] : [], page: 1, limit: 12, total: kids.region_live ? 1 : 0 }); }
      return json({ gifts: [], page: 1, limit: 20, total: 0 });
    }
    if (url.pathname === '/api/lg/regions') return json({ regions: REGIONS });
    if (url.pathname === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, seen };
}
const LIVE = { enabled: true, region_live: true, live_area_ids: [AREA] };
const OFF = { enabled: false, region_live: false, live_area_ids: [] };
const NOT_LIVE = { enabled: true, region_live: false, live_area_ids: [] };
const boxesOverlap = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const color = (page, sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);

for (const locale of ['nl', 'en']) {
  const exitText = locale === 'nl' ? 'Naar LocalGifts' : 'Back to LocalGifts';
  for (const width of [320, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    // Regular Home, Kids live: entry shown under the logo, no overlap with the location / controls.
    {
      const { ctx, page, errs } = await open({ width, locale, kids: LIVE });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle', timeout: 120000 });
      const entry = page.getByTestId('nav-kids-entry');
      await entry.waitFor({ timeout: 20000 }).catch(() => {});
      ok(await entry.isVisible(), `${tag}: for kids. entry visible on Home when live`);
      ok((await entry.textContent())?.trim() === 'for kids.', `${tag}: entry text`);
      const eb = await entry.boundingBox(); const lb = await page.getByTestId('nav-logo').boundingBox();
      const pin = await page.getByTestId('nav-location-pill').boundingBox(); const ctr = await page.getByTestId('nav-controls').boundingBox();
      const hdr = await page.getByTestId('consumer-header').boundingBox();
      ok(eb && eb.height >= 24 && eb.width >= 24, `${tag}: entry target >= 24px (${eb?.width}x${eb?.height})`);
      ok(!boxesOverlap(eb, pin) && !boxesOverlap(eb, ctr) && !boxesOverlap(lb, pin), `${tag}: no header overlap`);
      ok(eb && hdr && eb.y + eb.height <= hdr.y + hdr.height + 0.5, `${tag}: entry inside header`);
      ok(await page.evaluate(() => document.querySelector('[data-world]')?.dataset.world === 'regular'), `${tag}: regular world on Home`);
      if (width < 1024) ok((await page.getByTestId('bottom-nav-home').getAttribute('href')) === '/home', `${tag}: bottom Home tab regular on Home`);
      const btnBg = await color(page, '[data-testid="home-hero"] button', 'backgroundColor');
      ok(!/255, 120, 0/.test(btnBg), `${tag}: regular Home keeps its red button (${btnBg})`);
      await page.screenshot({ path: `${SHOTS}/home-live-${locale}-${width}.png` });
      // Click through to Kids Home.
      await entry.click();
      await page.waitForURL('**/kids', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/kids', `${tag}: entry opens /kids`);
      await page.getByTestId('kids-home').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('kids-hero').isVisible(), `${tag}: Kids hero visible`);
      ok(await page.evaluate(() => document.querySelector('[data-world]')?.classList.contains('theme-kids')), `${tag}: theme-kids on shell`);
      const kbg = await color(page, '[data-testid="kids-discover"]', 'backgroundColor');
      ok(/255, 120, 0/.test(kbg), `${tag}: Kids CTA orange (${kbg})`);
      ok(await page.getByTestId('nav-kids-mark').isVisible(), `${tag}: Kids logo mark visible`);
      const kr = await page.getByTestId('kids-discover').evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
      ok(kr >= 20, `${tag}: Kids CTA is a pill (radius ${kr})`);
      if (width < 1024) {
        ok((await page.getByTestId('bottom-nav-home').getAttribute('href')) === '/kids', `${tag}: bottom Home tab opens Kids Home`);
        ok((await page.getByTestId('bottom-nav-home').getAttribute('aria-current')) === 'page', `${tag}: bottom Home tab active on Kids Home`);
      }
      ok((await page.getByTestId('nav-logo').getAttribute('href')) === '/kids', `${tag}: Kids logo goes to /kids`);
      ok(!(await page.getByTestId('nav-kids-entry').count()), `${tag}: no entry link inside Kids`);
      const kb = await page.getByTestId('nav-logo').boundingBox(); const pin2 = await page.getByTestId('nav-location-pill').boundingBox();
      ok(!boxesOverlap(kb, pin2), `${tag}: Kids logo does not overlap location`);
      await page.getByTestId('kids-gift-grid').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('kids-gift-grid').locator('a').count()) >= 1, `${tag}: approved Kids Gift shown`);
      ok((await page.getByTestId('kids-supervised').isVisible()), `${tag}: with-an-adult note shown`);
      ok((await page.getByTestId('kids-exit').textContent())?.includes(exitText), `${tag}: exit text ${exitText}`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/kids-home-${locale}-${width}.png` });
      await page.getByTestId('kids-exit').click();
      await page.waitForURL('**/home', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/home', `${tag}: exit returns to /home`);
      ok(await page.evaluate(() => !document.querySelector('[data-world]')?.classList.contains('theme-kids')), `${tag}: theme removed after exit`);
      ok(!errs.length, `${tag}: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
  // Kids off: no entry on Home; /kids shows the not-available state with a way back; no Kids Gifts requested.
  for (const [name, kids] of [['off', OFF], ['not-live', NOT_LIVE]]) {
    const tag = `${locale} ${name}`;
    const { ctx, page, errs, seen } = await open({ width: 390, locale, kids });
    await page.goto(`${APP}/home`, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByTestId('nav-logo').waitFor({ timeout: 20000 });
    ok(!(await page.getByTestId('nav-kids-entry').count()), `${tag}: no entry on Home`);
    await page.goto(`${APP}/kids`, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByTestId('kids-unavailable').waitFor({ timeout: 20000 }).catch(() => {});
    const txt = await page.getByTestId('kids-unavailable').textContent().catch(() => '');
    const want = name === 'off' ? (locale === 'nl' ? 'niet beschikbaar' : "isn't available") : (locale === 'nl' ? 'nog niet zoveel' : 'not much to discover');
    ok(txt.includes(want), `${tag}: unavailable copy (${txt})`);
    ok(txt.includes(exitText), `${tag}: exit link in unavailable state`);
    ok(!seen.kidsGifts.length, `${tag}: no Kids Gifts request when not live`);
    ok(!(await page.getByTestId('kids-hero').count()), `${tag}: no hero when not live`);
    await page.screenshot({ path: `${SHOTS}/kids-${name}-${locale}.png` });
    ok(!errs.length, `${tag}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}
// Other shell pages never show the entry (Home only).
{
  const { ctx, page } = await open({ width: 390, locale: 'nl', kids: LIVE });
  await page.goto(`${APP}/discover`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('nav-logo').waitFor({ timeout: 20000 });
  ok(!(await page.getByTestId('nav-kids-entry').count()), 'discover: no Kids entry');
  await ctx.close();
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
if (fail) { console.log(fails.join('\n')); process.exit(1); }
