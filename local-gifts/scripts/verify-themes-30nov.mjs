// Discover theme circles (client brief 04, 30 Nov 2026): the circle row at the top of Discover and the full-screen post viewer, plus the
// category tile outlines. Every API call is mocked in the browser with the real GET /api/lg/discover/themes shape; nothing is written.
// Checks NL + EN, 320 / 390 / 1280 px, light + dark: circles in order with the category ring colour; the viewer's progress segments,
// theme name, storefront line "business · region", photo, headline + short text at the chosen position (bottom left above the button,
// top left below the header), the "Bekijk deze Gift" / "View this Gift" link to the right Gift; tap right / left, arrow keys, next theme
// after the last post; × and Escape close back to the same scroll position with focus on the circle; an empty short text takes no space;
// no circle row when the region has no theme; tiles with a thin outline in the category colour; no horizontal scroll, no page errors.
//   APP=http://localhost:3100 node scripts/verify-themes-30nov.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en THEMES=light,dark)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/themes-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const toRgb = (page, c) => page.evaluate((c) => { if (!c || c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, c);

// Photos are served by the mock as a 1x1 PNG, so the page stays offline.
const IMG = (n) => `http://localhost:3001/test-img/${n}.png`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const G = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (id, gift, business, extra = {}) => ({ id, gift_id: G(gift), photo_url: IMG(id), business_name: business, text_position: 'bottom_left', headline: { nl: `Kop ${id}`, en: `Headline ${id}` }, description: { nl: `Korte tekst ${id}`, en: `Short text ${id}` }, ...extra });
const THEMES = {
  area: { id: 'area-h', name: { nl: 'Regio Haarlem', en: 'Haarlem region' } },
  themes: [
    {
      id: 'theme-ontbijt', name: { nl: 'Ontbijt op bed', en: 'Breakfast in bed' }, thumbnail_url: IMG('thumb1'), category: 'eat_drink',
      posts: [
        post('p1', 1, 'Café De Test', { headline: { nl: 'Nog even blijven liggen.', en: 'Stay in bed a little longer.' }, description: { nl: 'Een ontbijtje voor twee, thuisbezorgd.', en: 'Breakfast for two, delivered.' } }),
        post('p2', 2, 'Bakkerij Zand'),
        post('p3', 1, 'Café De Test', { text_position: 'top_left', description: { nl: null, en: null } }),
        post('p4', 3, 'Spa Haarlem'),
      ],
    },
    { id: 'theme-workshops', name: { nl: 'Workshops', en: 'Workshops' }, thumbnail_url: IMG('thumb2'), category: 'experiences', posts: [post('p5', 4, 'Atelier Noord')] },
  ],
};
const CATS = [
  ['3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', 'Shops', 'Winkels'], ['9a3dae7b-2340-4373-bc39-fe41027f59f3', 'Eat & Drink', 'Eten & Drinken'],
  ['53c1bc93-bc29-4647-a3a1-3909dc375fdc', 'Experiences', 'Ervaringen'], ['7f391da4-2212-41c1-8d6e-eff1b83ebeb8', 'Services & Care', 'Diensten & Zorg'],
].map(([id, name, nameNl], i) => ({ id, name, name_nl: nameNl, name_en: name, is_active: true, sort_order: i + 1, subcategories: [] }));
const gift = (n) => ({ id: G(100 + n), type: 'offer', title_nl: `Gift ${n}`, title_en: `Gift ${n}`, price_cents: 2500, image_url: null, images: [], location: { id: `l${n}`, name: 'Zaak', city: { name: 'Haarlem' } }, availability_state: 'live' });
const RING = { eat_drink: 'rgb(8, 123, 64)', experiences: 'rgb(233, 107, 0)', shops: 'rgb(214, 40, 40)', services_care: 'rgb(8, 117, 181)' };
const T = { nl: { cta: 'Bekijk deze Gift', close: 'Sluiten', open: 'Open thema Ontbijt op bed' }, en: { cta: 'View this Gift', close: 'Close', open: 'Open theme Breakfast in bed' } };

const browser = await chromium.launch();
async function open({ width, locale, theme, themes = THEMES }) {
  const ctx = await browser.newContext({ viewport: { width, height: 820 } });
  await ctx.addInitScript(({ l, th }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, { l: locale, th: theme });
  const calls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (url.pathname.startsWith('/test-img/')) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PNG });
    if (req.method() === 'OPTIONS') return json({});
    if (req.method() !== 'GET') return json({});
    if (url.pathname === '/api/lg/discover/themes') { calls.push(Object.fromEntries(url.searchParams)); return json(themes); }
    if (url.pathname === '/api/categories') return json(CATS);
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/lg/gifts') return json({ gifts: Array.from({ length: 12 }, (_, i) => gift(i)), total: 12, page: 1, limit: 20 });
    if (url.pathname === '/api/lg/places') return json({ places: [], total: 0 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, calls };
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const viewerState = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-testid="theme-viewer"]');
  if (!v) return null;
  const r = (sel) => v.querySelector(sel)?.getBoundingClientRect() ?? null;
  const cta = v.querySelector('[data-testid="theme-post-cta"]');
  return {
    postId: v.dataset.postId, themeId: v.dataset.themeId, modal: v.getAttribute('aria-modal'), label: v.getAttribute('aria-label'),
    segments: [...v.querySelectorAll('[data-testid="theme-progress"] [data-done]')].map((s) => s.dataset.done).join(''),
    name: v.querySelector('[data-testid="theme-viewer-name"]')?.innerText ?? '',
    business: v.querySelector('[data-testid="theme-post-business"]')?.innerText.trim() ?? '',
    hasStoreIcon: !!v.querySelector('[data-testid="theme-post-business"] svg'),
    headline: v.querySelector('[data-testid="theme-post-headline"]')?.innerText ?? '',
    description: v.querySelector('[data-testid="theme-post-description"]')?.innerText ?? null,
    position: v.querySelector('[data-testid="theme-post-text"]')?.dataset.position,
    photo: v.querySelector('[data-testid="theme-post-photo"]')?.getAttribute('src'),
    cta: cta?.innerText.trim(), href: cta?.getAttribute('href'),
    text: r('[data-testid="theme-post-text"]'), ctaBox: r('[data-testid="theme-post-cta"]'), header: r('[data-testid="theme-viewer-close"]'),
    box: v.getBoundingClientRect(),
  };
});

for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
  for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
    for (const theme of (process.env.THEMES || 'light,dark').split(',')) {
      const tag = `${locale} ${width}px ${theme}`; const L = T[locale];
      const { ctx, page, errs, calls } = await open({ width, locale, theme });
      try {
        await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await page.getByTestId('discover-themes-row').waitFor({ timeout: 120000 });
        if (theme === 'dark') ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: dark mode on`);
        ok(calls.length >= 1 && (calls[0].city === 'Haarlem' || calls[0].lat), `${tag}: themes asked for the current region (${JSON.stringify(calls[0])})`);

        // ── Circle row ──
        const circles = page.getByTestId('discover-theme-circle');
        ok(await circles.count() === 2, `${tag}: two circles`);
        const labels = await circles.evaluateAll((els) => els.map((e) => e.innerText.trim()));
        ok(JSON.stringify(labels) === JSON.stringify(locale === 'nl' ? ['Ontbijt op bed', 'Workshops'] : ['Breakfast in bed', 'Workshops']), `${tag}: circle labels ${labels}`);
        const rings = await page.getByTestId('discover-theme-ring').evaluateAll((els) => els.map((e) => getComputedStyle(e).borderTopColor));
        ok(await toRgb(page, rings[0]) === RING.eat_drink && await toRgb(page, rings[1]) === RING.experiences, `${tag}: ring colours by category (${rings})`);
        ok((await circles.first().getAttribute('aria-label')) === L.open, `${tag}: circle aria-label`);
        const order = await page.evaluate(() => {
          const y = (s) => document.querySelector(s)?.getBoundingClientRect().top ?? null;
          return { tabs: y('[role="tablist"], [data-testid="discover-tabs"]'), row: y('[data-testid="discover-themes-row"]'), banner: y('[data-testid="discover-banner"]') };
        });
        ok(order.row != null && order.banner != null && order.row < order.banner, `${tag}: circles at the top, above the banner (${JSON.stringify(order)})`);

        // ── Category tile outlines ──
        for (const [cat, rgb] of Object.entries(RING)) {
          const tile = page.getByTestId(`discover-cat-${cat}`);
          const st = await tile.evaluate((e) => { const s = getComputedStyle(e); return { w: parseFloat(s.borderTopWidth), c: s.borderTopColor, icon: getComputedStyle(e.querySelector('svg')).color }; });
          const border = await toRgb(page, st.c); const icon = await toRgb(page, st.icon);
          const near = (a, b) => { const p = (x) => x.match(/\d+/g).map(Number); return p(a).every((v, i) => Math.abs(v - p(b)[i]) <= 6); };
          ok(st.w >= 1 && st.w <= 2 && near(border, rgb), `${tag}: ${cat} tile thin outline in the category colour (${st.w}px ${border})`);
          ok(near(icon, rgb), `${tag}: ${cat} icon matches the outline (${icon})`);
        }
        ok(await noHScroll(page), `${tag}: no horizontal scroll on Discover`);

        // ── Viewer ──
        await page.evaluate(() => window.scrollTo(0, 120));
        const scrollBefore = await page.evaluate(() => window.scrollY);
        await circles.first().click();
        await page.getByTestId('theme-viewer').waitFor();
        let s = await viewerState(page);
        ok(s.modal === 'true' && s.label.includes(locale === 'nl' ? 'Ontbijt op bed' : 'Breakfast in bed'), `${tag}: dialog aria (${s.label})`);
        ok(s.postId === 'p1' && s.segments === '1000', `${tag}: first post, 4 segments, first filled (${s.segments})`);
        ok(s.name === (locale === 'nl' ? 'Ontbijt op bed' : 'Breakfast in bed'), `${tag}: theme name ${s.name}`);
        ok(s.business === `Café De Test · ${locale === 'nl' ? 'Regio Haarlem' : 'Haarlem region'}` && s.hasStoreIcon, `${tag}: storefront line "${s.business}"`);
        ok(s.headline === (locale === 'nl' ? 'Nog even blijven liggen.' : 'Stay in bed a little longer.') && s.description === (locale === 'nl' ? 'Een ontbijtje voor twee, thuisbezorgd.' : 'Breakfast for two, delivered.'), `${tag}: live headline + text`);
        ok(s.photo === IMG('p1'), `${tag}: post photo as background`);
        ok(s.cta === L.cta && s.href === `/gift/${G(1)}`, `${tag}: Gift button "${s.cta}" -> ${s.href}`);
        ok(s.position === 'bottom_left' && s.text.bottom <= s.ctaBox.top && s.ctaBox.top - s.text.bottom < 60, `${tag}: bottom left = just above the button`);
        ok(s.text.left < s.box.left + 40 && s.ctaBox.left < s.box.left + 40, `${tag}: text and button left aligned`);
        ok(await page.evaluate(() => document.activeElement?.dataset?.testid) === 'theme-viewer-close', `${tag}: focus moves into the viewer`);
        if (width >= 1280) ok(s.box.width <= 431 && s.box.height <= 861, `${tag}: desktop viewer is phone-sized (${s.box.width}x${s.box.height})`);
        else ok(Math.abs(s.box.width - width) < 1, `${tag}: phone viewer is full width`);
        if (width === 390) await page.screenshot({ path: `${SHOTS}/viewer-${locale}-${theme}-bottom.png` });

        // tap right = next (other business, other Gift)
        await page.mouse.click(s.box.left + s.box.width * 0.8, s.box.top + s.box.height * 0.45);
        s = await viewerState(page);
        ok(s.postId === 'p2' && s.segments === '1100' && s.business.startsWith('Bakkerij Zand') && s.href === `/gift/${G(2)}`, `${tag}: tap right -> post 2, Bakkerij Zand, Gift 2 (${s.postId} ${s.business} ${s.href})`);
        // tap left = previous
        await page.mouse.click(s.box.left + s.box.width * 0.12, s.box.top + s.box.height * 0.45);
        ok((await viewerState(page)).postId === 'p1', `${tag}: tap left -> post 1`);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        s = await viewerState(page);
        ok(s.postId === 'p3' && s.position === 'top_left', `${tag}: arrow keys -> post 3 (top left)`);
        ok(s.description === null, `${tag}: empty short text renders nothing`);
        ok(s.text.top >= s.header.bottom && s.text.top - s.header.bottom < 80 && s.ctaBox.bottom > s.box.bottom - 80, `${tag}: top left = below the header, button stays at the bottom`);
        if (width === 390) await page.screenshot({ path: `${SHOTS}/viewer-${locale}-${theme}-top.png` });
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        s = await viewerState(page);
        ok(s.themeId === 'theme-workshops' && s.postId === 'p5' && s.segments === '1', `${tag}: after the last post the next theme follows`);
        await page.keyboard.press('ArrowLeft');
        ok((await viewerState(page)).postId === 'p4', `${tag}: back from the next theme to the last post`);

        // × closes, back to the same place, focus on the circle
        await page.getByTestId('theme-viewer-close').click();
        await page.getByTestId('theme-viewer').waitFor({ state: 'detached' });
        ok(Math.abs(await page.evaluate(() => window.scrollY) - scrollBefore) <= 2, `${tag}: same Discover scroll position after ×`);
        ok(await page.evaluate(() => document.activeElement?.dataset?.testid) === 'discover-theme-circle', `${tag}: focus back on the circle`);
        ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow) !== 'hidden', `${tag}: page scroll released`);
        // keyboard open + Escape
        await circles.nth(1).focus();
        await page.keyboard.press('Enter');
        await page.getByTestId('theme-viewer').waitFor();
        ok((await viewerState(page)).postId === 'p5', `${tag}: second circle opens its first post`);
        await page.keyboard.press('Escape');
        await page.getByTestId('theme-viewer').waitFor({ state: 'detached' });
        ok(true, `${tag}: Escape closes`);
        ok(await noHScroll(page), `${tag}: no horizontal scroll after closing`);
        ok(!errs.length, `${tag}: no page errors (${errs.join(' | ')})`);
      } catch (e) {
        ok(false, `${tag}: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: `${SHOTS}/error-${locale}-${width}-${theme}.png` }).catch(() => {});
      }
      await ctx.close();
    }
  }
}

// Region without themes: no circle row (and the rest of Discover unchanged).
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl', theme: 'light', themes: { area: THEMES.area, themes: [] } });
  await page.goto(`${APP}/discover`, { waitUntil: 'networkidle', timeout: 180000 });
  await page.getByTestId('discover-banner').waitFor({ timeout: 120000 });
  ok(await page.getByTestId('discover-themes').count() === 0, 'no themes: no circle row');
  ok(!errs.length, `no themes: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
// The Gift button opens the Gift.
{
  const { ctx, page } = await open({ width: 390, locale: 'en', theme: 'light' });
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('discover-theme-circle').first().click();
  await page.getByTestId('theme-post-cta').click();
  await page.waitForURL(`**/gift/${G(1)}`, { timeout: 60000 }).catch(() => {});
  ok(page.url().endsWith(`/gift/${G(1)}`), `Gift button navigates to the Gift (${page.url()})`);
  ok(await page.getByTestId('theme-viewer').count() === 0, 'viewer gone after opening the Gift');
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
for (const f of fails) console.log('FAIL', f);
process.exit(fail ? 1 : 0);
