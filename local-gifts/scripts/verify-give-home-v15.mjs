// Give Home V15 (18 Nov 2026): hero widgets + reusable occasion pages + "Alle momenten", in a real browser, NL + EN,
// 320 / 375 / 390 / 430 / 768 (tablet) / 1280. Production build; every API call is mocked inside the browser (nothing leaves localhost).
//   APP=http://localhost:3220 node scripts/verify-give-home-v15.mjs     (WIDTHS=..., ENGINE=firefox supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions, ENGINE } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3220';
const SHOTS = process.env.SHOTS || `/tmp/give-home-v15-shots-${ENGINE}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const CATS = [
  { id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1 },
  { id: '9a3dae7b-2340-4373-bc39-fe41027f59f3', name: 'Eat & Drink', name_nl: 'Eten & Drinken', is_active: true, sort_order: 2 },
  { id: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', name: 'Experiences', name_nl: 'Ervaringen', is_active: true, sort_order: 3 },
  { id: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8', name: 'Services & Care', name_nl: 'Diensten & Zorg', is_active: true, sort_order: 4 },
];
const occ = (key, nl, en, extra = {}) => ({ key, title: nl.title, tile_label: { nl: nl.tile, en: en.tile }, banner_title: { nl: nl.tile, en: en.tile }, banner_text: { nl: nl.text, en: en.text }, tile_image_url: '/give-home/occ-christmas.jpg', banner_image_url: null, countdown_days: null, ...extra });
const KERST = { key: 'kerst', title: { nl: 'Kerstcadeaus', en: 'Christmas gifts' }, tile_label: { nl: 'Kerst', en: 'Christmas' }, banner_title: { nl: 'Kerst', en: 'Christmas' }, banner_text: { nl: 'Geef dit jaar iets lokaals onder de kerstboom.', en: 'Give something local under the tree this year.' }, tile_image_url: '/give-home/occ-christmas.jpg', banner_image_url: null, countdown_days: 37 };
const VERJ = { key: 'verjaardag', title: { nl: 'Verjaardagscadeaus', en: 'Birthday gifts' }, tile_label: { nl: 'Verjaardag', en: 'Birthday' }, banner_title: { nl: 'Verjaardag', en: 'Birthday' }, banner_text: { nl: 'Verras iemand met een cadeau dat echt past.', en: 'Surprise someone with a gift that truly fits.' }, tile_image_url: '/give-home/occ-birthday.jpg', banner_image_url: '/give-home/banner-verjaardag.jpg', countdown_days: null };
const BEDANK = { key: 'bedankje', title: { nl: 'Bedankcadeaus', en: 'Thank-you gifts' }, tile_label: { nl: 'Bedankje', en: 'Thank you' }, banner_title: { nl: 'Bedankje', en: 'Thank you' }, banner_text: { nl: 'Een klein gebaar, een groot verschil.', en: 'A small gesture, a big difference.' }, tile_image_url: '/give-home/occ-thank-you.jpg', banner_image_url: '/give-home/banner-bedankje.jpg', countdown_days: null };
const BROKEN = { ...VERJ, key: 'kapot', banner_image_url: '/give-home/does-not-exist.jpg' };
void occ;

const LOC = { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' }, images: [] };
const gift = (id, category, price, title, created) => ({ id, type: 'offer', title_nl: title, title_en: title, category, price_cents: price, value_cents: null, image_url: null, is_flexible_value: false, enabled_value_cents: null, availability_state: 'live', created_at: created, location: LOC, rating_average: null, rating_count: 0 });
const GIFTS = [gift('g1', 'eat_drink', 5900, 'Diner voor twee', '2026-10-01'), gift('g2', 'shops', 2750, 'Bloemenboeket', '2026-11-10'), gift('g3', 'experiences', 3950, 'High tea voor twee', '2026-09-01')].map((g, i) => ({ ...g, occasion_order: i }));

const browser = await engine.launch();
async function open({ width, locale, height = 900, list = [KERST, VERJ, BEDANK] }) {
  const ctx = await browser.newContext(ctxOptions(width, height));
  const hits = [];
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; hits.push(p);
      if (p === '/api/lg/occasion-pages') return json({ occasions: list });
      const m = p.match(/^\/api\/lg\/occasion-pages\/([a-z0-9-]+)$/);
      if (m) {
        const o = [KERST, VERJ, BEDANK, BROKEN].find((x) => x.key === m[1]);
        if (!o) return json({ error: 'occasion_not_found' }, 404);
        return json({ occasion: o, gifts: o.key === 'bedankje' ? [] : GIFTS });
      }
      if (p === '/api/categories') return json(CATS);
      if (p.startsWith('/api/lg/cms')) return json({});
      if (p === '/api/business/me' || p === '/api/customer/me') return json({ error: 'x' }, 401);
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, hits };
}
const box = (page, sel) => page.locator(sel).first().boundingBox();
const overlap = (a, b) => !!a && !!b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
// Page-level horizontal scroll plus any spilling element inside the page content (the shared top bar is outside this scope).
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('[data-testid=give-hero] *, [data-testid=give-reasons] *, [data-testid=occasion-page] *, [data-testid=all-moments] *')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX !== 'visible'));

const T = {
  nl: { cta: 'Help me kiezen', celebrate: process.env.GEVEN_V2 === '1' ? 'Iets te vieren?' : 'Binnenkort iets te vieren?' /* Geven V2 (Dec 2026, preview flag NEXT_PUBLIC_GEVEN_V2) renames it */, cal: 'Jouw cadeaukalender', tiles: ['Kerst', 'Verjaardag', 'Bedankje'], days: '37 dagen', today: 'Vandaag', empty: 'Voor deze gelegenheid zijn er nog geen cadeaus beschikbaar.', emptyCta: 'Ontdek alle cadeaus', all: 'Alle momenten', unavailable: 'Deze gelegenheid is niet beschikbaar', count3: '3 cadeaus', count1: '1 cadeau', alle: 'Alle (3)', sortPrice: 'Prijs: laag naar hoog' },
  en: { cta: 'Help me choose', celebrate: 'Something to celebrate?', cal: 'Your gift calendar', tiles: ['Christmas', 'Birthday', 'Thank you'], days: '37 days', today: 'Today', empty: 'There are no gifts available for this occasion yet.', emptyCta: 'Discover all gifts', all: 'All moments', unavailable: 'This occasion is not available', count3: '3 gifts', count1: '1 gift', alle: 'All (3)', sortPrice: 'Price: low to high' },
};

const WIDTHS = (process.env.WIDTHS || '320,375,390,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${width}px ${locale}`;
    // ── Give hero + widgets ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      await page.getByTestId('give-occasion-tile-kerst').waitFor({ timeout: 20000 }).catch(() => {});
      const hero = page.getByTestId('give-hero');
      ok((await page.getByTestId('give-help-me-choose').innerText()).includes(L.cta), `${tag} hero keeps "${L.cta}"`);
      ok((await page.getByTestId('give-occasions-widget').innerText()).includes(L.celebrate), `${tag} widget "${L.celebrate}"`);
      ok((await page.getByTestId('give-calendar-widget').innerText()).includes(L.cal), `${tag} widget "${L.cal}"`);
      const labels = await page.locator('[data-testid^=give-occasion-tile-]').allInnerTexts();
      ok(labels.length === 3 && L.tiles.every((x, i) => labels[i].startsWith(x)), `${tag} tiles in order ${JSON.stringify(labels)}`);
      ok(!labels.join(' ').match(/Sinterklaas|Nieuwjaar|New Year/), `${tag} no Sinterklaas / Nieuwjaar`);
      ok(await page.getByTestId('give-occasion-countdown').count() === 1 && (await page.getByTestId('give-occasion-countdown').innerText()) === L.days, `${tag} only Christmas has a countdown (${L.days})`);
      const heroBox = await hero.boundingBox();
      const widgets = await box(page, '[data-testid=give-hero-widgets]');
      const cta = await box(page, '[data-testid=give-help-me-choose]');
      const photo = await box(page, '[data-testid=give-hero-photo]');
      // 20 Nov 2026 approved mockup: the occasion row and calendar sit BELOW the hero (was: inside it, V15).
      ok(widgets && heroBox && widgets.y >= heroBox.y + heroBox.height - 1, `${tag} widgets below the hero (20 Nov mockup)`);
      ok(!overlap(widgets, cta), `${tag} widgets never overlap the CTA`);
      if (width < 1024) {
        ok(photo && Math.abs((photo.y + photo.height) - (heroBox.y + heroBox.height)) < 2, `${tag} photo fills to the hero bottom (no white strip)`);
        ok(photo && photo.y < widgets.y + widgets.height + 60, `${tag} photo continues straight under the content (no gap)`);
      }
      if (width < 1024) ok(widgets.width >= Math.min(width, 672) - 40, `${tag} widgets full width under the hero at ${width} (20 Nov mockup)`);
      if (width < 390) ok(widgets.y >= cta.y + cta.height - 1, `${tag} widgets stack below the CTA at ${width}`);
      const tileBoxes = await Promise.all(['kerst', 'verjaardag', 'bedankje'].map((k) => box(page, `[data-testid=give-occasion-tile-${k}]`)));
      ok(tileBoxes.every((b) => b && b.height >= 44 && b.width >= 44), `${tag} tiles ≥ 44px tap targets ${JSON.stringify(tileBoxes.map((b) => b && [Math.round(b.width), Math.round(b.height)]))}`);
      const calBox = await box(page, '[data-testid=give-calendar-widget]');
      ok(calBox && calBox.height >= 44, `${tag} calendar widget ≥ 44px`);
      ok((cta?.height ?? 0) >= 44, `${tag} CTA ≥ 44px`);
      ok(await noHScroll(page), `${tag} no horizontal scroll`);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('[data-testid=give-hero] h1, [data-testid=give-hero] h2, [data-testid=give-hero] p')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis').length);
      ok(clipped === 0, `${tag} no clipped hero text`);
      await page.screenshot({ path: `${SHOTS}/give-${width}-${locale}.png` });
      // 20 Nov 2026: a tile opens Give Step 2 with its occasion selected; the occasion page itself is still reachable (All moments, links)
      ok(await page.getByTestId('give-occasion-tile-kerst').getAttribute('href').then((h) => (h ?? '').startsWith('/give/wish?occasion=christmas')), `${tag} Kerst tile opens Give Step 2 with christmas`);
      await page.goto(`${APP}/give/occasions/kerst`, { waitUntil: 'networkidle' });
      await page.evaluate(() => history.replaceState(null, '', location.href));
      ok(page.url().endsWith('/give/occasions/kerst'), `${tag} Kerst page opens`);
      await page.getByTestId('occasion-page').waitFor({ timeout: 15000 }).catch(() => {});
      ok((await page.getByTestId('occasion-title').innerText()) === (locale === 'nl' ? 'Kerstcadeaus' : 'Christmas gifts'), `${tag} Christmas page title`);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'false', `${tag} Christmas without banner image: neutral header, no broken image`);
      ok((await page.getByTestId('occasion-countdown').innerText()).includes(L.days), `${tag} Christmas page countdown`);
      await page.getByTestId('occasion-back').click();
      await page.waitForURL(/\/give$/, { timeout: 15000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/give', `${tag} back returns to Give`);
      // title arrow -> Alle momenten
      await page.getByTestId('give-occasions-all').click();
      await page.waitForURL(/\/give\/occasions$/, { timeout: 15000 }).catch(() => {});
      await page.getByTestId('all-moments').waitFor({ timeout: 15000 }).catch(() => {});
      ok(await page.locator('[data-testid^=all-moments-]').filter({ has: page.locator('img') }).count() === 3, `${tag} "${L.all}" lists the 3 active occasions`);
      ok((await page.locator('h1').innerText()) === L.all, `${tag} "${L.all}" title`);
      await page.screenshot({ path: `${SHOTS}/all-moments-${width}-${locale}.png` });
      // calendar widget -> existing calendar (guest gets the sign-in explanation)
      await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      await page.getByTestId('give-calendar-widget').click();
      await page.waitForURL(/\/calendar|\/sign-in/, { timeout: 15000 }).catch(() => {});
      ok(/\/calendar|\/sign-in/.test(page.url()), `${tag} calendar widget opens the existing calendar (${new URL(page.url()).pathname})`);
      ok(errs.length === 0, `${tag} Give no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // ── Occasion pages ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/give/occasions/verjaardag`, { waitUntil: 'networkidle' });
      await page.getByTestId('occasion-grid').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('occasion-title').innerText()) === (locale === 'nl' ? 'Verjaardagscadeaus' : 'Birthday gifts'), `${tag} Birthday title`);
      ok((await page.getByTestId('occasion-banner-title').innerText()) === (locale === 'nl' ? 'Verjaardag' : 'Birthday'), `${tag} Birthday banner title (HTML)`);
      ok((await page.getByTestId('occasion-banner-text').innerText()) === VERJ.banner_text[locale], `${tag} Birthday banner text exact`);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'true', `${tag} Birthday uses banner 02`);
      ok(await page.locator('[data-testid=occasion-banner] img[src*="banner-verjaardag"]').count() === 1, `${tag} banner image is banner-verjaardag`);
      ok(await page.getByTestId('occasion-countdown').count() === 0, `${tag} no countdown on Birthday`);
      ok((await page.getByTestId('occasion-count').innerText()) === L.count3, `${tag} count "${L.count3}"`);
      ok((await page.getByTestId('occasion-chip-all').innerText()) === L.alle, `${tag} chip "${L.alle}"`);
      const titles = async () => page.locator('[data-testid=occasion-grid] > *').allInnerTexts();
      ok((await titles())[0].includes('Diner voor twee'), `${tag} "Most relevant" = Admin order`);
      await page.getByTestId('occasion-chip-shops').click();
      ok((await page.getByTestId('occasion-count').innerText()) === L.count1 && (await titles()).length === 1 && (await titles())[0].includes('Bloemenboeket'), `${tag} category chip filters`);
      await page.getByTestId('occasion-chip-all').click();
      await page.getByTestId('occasion-sort').click();
      await page.getByTestId('occasion-sort-price_asc').click();
      const t2 = await titles();
      ok(t2[0].includes('Bloemenboeket') && t2[2].includes('Diner voor twee'), `${tag} sort price low → high`);
      ok((await page.getByTestId('occasion-sort').innerText()).includes(L.sortPrice), `${tag} sort label`);
      ok(await noHScroll(page), `${tag} occasion page no horizontal scroll`);
      const bannerBox = await box(page, '[data-testid=occasion-banner]');
      const bt = await box(page, '[data-testid=occasion-banner-title]');
      ok(bannerBox && bt && bt.x + bt.width <= bannerBox.x + bannerBox.width + 1 && bt.y + bt.height <= bannerBox.y + bannerBox.height + 1, `${tag} banner text inside banner`);
      await page.screenshot({ path: `${SHOTS}/occasion-verjaardag-${width}-${locale}.png` });
      // refresh keeps the page
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('occasion-grid').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('occasion-page').getAttribute('data-occasion') === 'verjaardag', `${tag} refresh keeps the occasion page`);
      // gift card opens Gift detail
      ok((await page.locator('[data-testid=occasion-grid] a[href*="/gift/"]').first().getAttribute('href'))?.includes('/gift/g1'), `${tag} card links to existing Gift detail`);
      // empty
      await page.goto(`${APP}/give/occasions/bedankje`, { waitUntil: 'networkidle' });
      await page.getByTestId('occasion-empty').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('occasion-empty').innerText()).includes(L.empty), `${tag} empty-state copy exact`);
      ok((await page.getByTestId('occasion-empty-cta').innerText()) === L.emptyCta && (await page.getByTestId('occasion-empty-cta').getAttribute('href')) === '/discover', `${tag} empty CTA → Discover`);
      ok(await page.locator('[data-testid=occasion-banner] img[src*="banner-bedankje"]').count() === 1, `${tag} Thank You uses banner 03`);
      await page.screenshot({ path: `${SHOTS}/occasion-bedankje-${width}-${locale}.png` });
      // inactive / unknown
      await page.goto(`${APP}/give/occasions/sinterklaas`, { waitUntil: 'networkidle' });
      await page.getByTestId('occasion-unavailable').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('occasion-unavailable').innerText()).includes(L.unavailable), `${tag} inactive deep link: clear unavailable state`);
      // missing banner file
      await page.goto(`${APP}/give/occasions/kapot`, { waitUntil: 'networkidle' });
      await page.getByTestId('occasion-banner').waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(800);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'false', `${tag} broken banner image falls back to the neutral header`);
      ok(errs.length === 0, `${tag} occasion pages no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
// Countdown day states + nothing active
{
  const r = await open({ width: 390, locale: 'nl', list: [{ ...KERST, countdown_days: 0 }, VERJ, BEDANK] });
  await r.page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
  await r.page.getByTestId('give-occasion-countdown').waitFor({ timeout: 20000 }).catch(() => {});
  ok((await r.page.getByTestId('give-occasion-countdown').innerText()) === 'Vandaag', 'Dec 25 shows "Vandaag"');
  await r.ctx.close();
  const r1 = await open({ width: 390, locale: 'nl', list: [{ ...KERST, countdown_days: 1 }, VERJ, BEDANK] });
  await r1.page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
  await r1.page.getByTestId('give-occasion-countdown').waitFor({ timeout: 20000 }).catch(() => {});
  ok((await r1.page.getByTestId('give-occasion-countdown').innerText()) === '1 dag', 'Dec 24 shows "1 dag"');
  await r1.ctx.close();
  const r2 = await open({ width: 390, locale: 'nl', list: [] });
  await r2.page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
  await r2.page.getByTestId('give-calendar-widget').waitFor({ timeout: 20000 }).catch(() => {});
  ok(await r2.page.getByTestId('give-occasions-widget').count() === 0 && await r2.page.getByTestId('give-calendar-widget').count() === 1, 'no active occasions: only the calendar widget, no empty box');
  ok(r.errs.length + r1.errs.length + r2.errs.length === 0, 'state checks no page errors');
  await r2.ctx.close();
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
