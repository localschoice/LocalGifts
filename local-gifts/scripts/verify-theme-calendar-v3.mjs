// Theme Calendar V3 (client banner pack 29 Dec 2026): Home carousel, Geven hero and the occasion results banner use the pack's three
// images per theme; text stays live UI; a row / occasion without a theme keeps its own artwork. API mocked in the browser.
// Build the app with NEXT_PUBLIC_THEME_CALENDAR_V3=1 (preview flag).   APP=http://localhost:3191 node scripts/verify-theme-calendar-v3.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3191';
const SHOTS = process.env.SHOTS || '/tmp/theme-v3-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const gift = (id, title) => ({ id, type: 'offer', title_nl: title, title_en: title, price_cents: 4500, value_cents: null, image_url: null, images: [], location: { id: 'l1', name: 'Zaak', city: { name: 'Haarlem' } }, availability_state: 'live', is_available: true });
const GIFTS = [gift('g1', 'Diner voor twee'), gift('g2', 'High tea')];
const row = (key, theme, bg = null) => ({ key, kind: 'seasonal', theme_key: theme, title: { nl: `Titel ${key}`, en: `Title ${key}` }, subtitle: { nl: 'Sub NL', en: 'Sub EN' }, see_all_href: '/discover', background_image_url: bg, gifts: GIFTS });
const EVER = { key: 'blij', kind: 'evergreen', theme_key: null, title: { nl: 'Blij', en: 'Happy' }, subtitle: { nl: '', en: '' }, see_all_href: '/discover', background_image_url: null, gifts: GIFTS };
const page = (key, bg) => ({ occasion: { key, banner_title: { nl: `Banner ${key}`, en: `Banner ${key}` }, banner_text: { nl: 'Tekst', en: 'Text' }, banner_image_url: bg, countdown_days: null, title: { nl: key, en: key } }, gifts: GIFTS });

const browser = await chromium.launch();
async function open({ width, locale, carousels, pages = {} }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json(carousels);
    const m = /^\/api\/lg\/occasion-pages\/([^/]+)$/.exec(url.pathname);
    if (m) return pages[m[1]] ? json(pages[m[1]]) : json({ error: 'not_found' }, 404);
    if (url.pathname === '/api/lg/occasion-pages') return json({ occasions: [] });
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    if (url.pathname === '/api/lg/gifts') return json({ gifts: [] });
    return json([]);
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page: p, errs };
}
// the image really loaded (not just an <img> with a src)
const loaded = (loc) => loc.evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false);
const srcOf = (loc) => loc.evaluate((img) => decodeURIComponent(img.currentSrc || img.src)).catch(() => '');

for (const locale of ['nl', 'en']) {
  for (const width of [360, 390, 1280]) {
    const tag = `${locale} ${width}px`;

    // 1. Home: the running campaign's carousel banner; title stays live text.
    {
      const { ctx, page: p, errs } = await open({ width, locale, carousels: { seasonal: row('moederdag', 'mothers-day'), evergreen: EVER } });
      await p.goto(`${APP}/home`, { waitUntil: 'networkidle' });
      const sea = p.getByTestId('home-carousel-seasonal');
      await sea.waitFor({ timeout: 20000 }).catch(() => {});
      const bg = sea.getByTestId('home-carousel-background');
      ok((await srcOf(bg)).includes('/themes/mothers-day/01-carrousel-banner.webp'), `${tag} Home uses the campaign's carousel banner`);
      ok(await loaded(bg), `${tag} Home banner image loads`);
      ok((await bg.getAttribute('class')).includes('object-[right_'), `${tag} Home banner positioned right centre`);
      ok((await sea.locator('h2').innerText()).includes(locale === 'nl' ? 'Titel moederdag' : 'Title moederdag'), `${tag} Home title is live text (${locale})`);
      const box = await bg.boundingBox();
      ok(box && box.width >= Math.min(width, 1024) * 0.9 - 40 && box.height >= 140, `${tag} Home banner fills its header (${box?.width}x${box?.height})`);
      ok(await p.getByTestId('home-carousel-evergreen').count() === 1, `${tag} evergreen row unchanged`);
      if (locale === 'nl') await sea.screenshot({ path: `${SHOTS}/home-${width}.png` });
      ok(!errs.length, `${tag} Home no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
    // 1b. A row without a theme keeps Admin's background.
    if (width === 390) {
      const { ctx, page: p } = await open({ width, locale, carousels: { seasonal: row('black-friday', null, '/home/carousel-kerst.jpg'), evergreen: EVER } });
      await p.goto(`${APP}/home`, { waitUntil: 'networkidle' });
      const bg = p.getByTestId('home-carousel-seasonal').getByTestId('home-carousel-background');
      await bg.waitFor({ timeout: 20000 }).catch(() => {});
      ok((await srcOf(bg)).includes('carousel-kerst.jpg'), `${tag} row without a theme keeps Admin's background`);
      await ctx.close();
    }

    // 2. Geven: the same campaign as Home.
    {
      const { ctx, page: p, errs } = await open({ width, locale, carousels: { seasonal: row('moederdag', 'mothers-day'), evergreen: EVER } });
      await p.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      const hero = p.getByTestId('give-hero');
      await hero.waitFor({ timeout: 20000 }).catch(() => {});
      await p.waitForFunction(() => document.querySelector('[data-testid=give-hero]')?.dataset.heroTheme, null, { timeout: 10000 }).catch(() => {});
      const photo = p.getByTestId('give-hero-photo');
      ok((await srcOf(photo)).includes('/themes/mothers-day/02-geven-banner.webp'), `${tag} Geven follows Home's campaign`);
      ok(await loaded(photo), `${tag} Geven banner loads`);
      ok(await p.getByTestId('give-help-me-choose').isVisible(), `${tag} Geven keeps "Help me kiezen"`);
      const copyBox = await hero.locator('h1').boundingBox(); const heroBox = await hero.boundingBox();
      ok(copyBox && heroBox && copyBox.x + copyBox.width <= heroBox.x + heroBox.width * 0.62, `${tag} Geven copy stays on the left`);
      if (locale === 'nl') await hero.screenshot({ path: `${SHOTS}/geven-campaign-${width}.png` });
      ok(!errs.length, `${tag} Geven no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
    // 2b. No campaign running (no seasonal row): the hero calendar's moment with its theme art.
    {
      const { ctx, page: p } = await open({ width, locale, carousels: { seasonal: null, evergreen: EVER } });
      await p.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      await p.waitForFunction(() => document.querySelector('[data-testid=give-hero]')?.dataset.heroMoment, null, { timeout: 15000 }).catch(() => {});
      const moment = await p.getByTestId('give-hero').getAttribute('data-hero-moment');
      const src = await srcOf(p.getByTestId('give-hero-photo'));
      ok(/\/themes\/[a-z-]+\/02-geven-banner\.webp/.test(src), `${tag} Geven without a campaign uses the season's banner (${moment} -> ${src.split('/themes/')[1]})`);
      if (locale === 'nl' && width === 390) await p.getByTestId('give-hero').screenshot({ path: `${SHOTS}/geven-season-${width}.png` });
      await ctx.close();
    }

    // 3. Results: the chosen occasion's banner, independent of the campaign; an occasion without a theme keeps its own image.
    {
      const { ctx, page: p, errs } = await open({ width, locale, carousels: { seasonal: row('moederdag', 'mothers-day'), evergreen: EVER }, pages: { kerst: page('kerst', '/give-home/banner-kerst.jpg'), jubileum: page('jubileum', '/give-home/banner-verjaardag.jpg') } });
      await p.goto(`${APP}/give/occasions/kerst`, { waitUntil: 'networkidle' });
      const banner = p.getByTestId('occasion-banner');
      await banner.waitFor({ timeout: 20000 }).catch(() => {});
      const img = banner.locator('img');
      ok((await srcOf(img)).includes('/themes/christmas/03-resultaten-banner.webp'), `${tag} results banner = chosen occasion (Christmas), not the campaign (Mother's Day)`);
      ok(await loaded(img), `${tag} results banner loads`);
      ok((await p.getByTestId('occasion-banner-title').innerText()).includes('Banner kerst'), `${tag} results title is live text`);
      if (locale === 'nl') await banner.screenshot({ path: `${SHOTS}/results-${width}.png` });
      await p.goto(`${APP}/give/occasions/jubileum`, { waitUntil: 'networkidle' });
      await p.getByTestId('occasion-banner').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await srcOf(p.getByTestId('occasion-banner').locator('img'))).includes('banner-verjaardag.jpg'), `${tag} occasion without a theme (Jubileum) keeps its own image`);
      ok(!errs.length, `${tag} results no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// 4. Every one of the 87 files is served.
{
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  const themes = ['new-year', 'valentines', 'womens-day', 'easter', 'kings-day', 'mothers-day', 'grandparents-day', 'graduation', 'fathers-day', 'thank-you', 'friendship', 'animal-day', 'halloween', 'sinterklaas', 'christmas', 'self-care', 'spring', 'summer', 'discover-local', 'cosy-autumn', 'just-because', 'warm-gesture', 'lunar-new-year', 'eid-al-fitr', 'holi', 'eid-al-adha', 'diwali', 'hanukkah', 'birthday'];
  let served = 0;
  for (const t of themes) for (const f of ['01-carrousel-banner.webp', '02-geven-banner.webp', '03-resultaten-banner.webp']) {
    const r = await p.request.get(`${APP}/themes/${t}/${f}`);
    if (r.ok() && (r.headers()['content-type'] ?? '').includes('webp')) served += 1;
  }
  ok(served === 87, `all 87 banner files served (${served})`);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => ` - ${f}`).join('\n'));
process.exit(fail ? 1 : 0);
