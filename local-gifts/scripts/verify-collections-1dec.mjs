// Shoppable collections (client brief 1 Dec 2026 #10 + reference p.19). Real browser; the API is mocked in the browser AND by a small
// mock server on port 3001 (the page's server-side fetch for link previews / 404). Nothing is written anywhere.
// NL + EN, 320 / 390 / 1280 px, light + dark:
//   compact banner (title, short description, back + share only), the real count ("6 cadeaus beschikbaar"), Ontdek Gift cards in the
//   collection's order without duplicates, only the location / distance pill and Sorteren (no Filters), sorting sends `sort` and keeps
//   the results inside the collection, the Gift card opens the normal Gift page; empty states (distance -> "adjust location"; other
//   zero results); unknown / inactive collection = 404 page; link preview metadata (title, description, cover);
//   the story viewer's title and "Bekijk alle cadeaus" open the same collection URL as the Ontdek title.
//   APP=http://localhost:3100 node scripts/verify-collections-1dec.mjs     (port 3001 must be free)
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { IMG, card, launch, noHScroll, openApp } from './lib/storiesMock.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/collections-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const HEADER = { id: 's-ontbijt', slug: 'ontbijt-op-bed', name: { nl: 'Ontbijt op bed', en: 'Breakfast in bed' }, description: { nl: 'Verras iemand met een heerlijk ontbijt, bezorgd aan huis of om samen van te genieten.', en: 'Surprise someone with a lovely breakfast, delivered or to enjoy together.' }, cover_url: IMG('cover'), category: 'eat_drink', area: { id: 'a', name: { nl: 'Regio Haarlem', en: 'Haarlem Area' } } };
const GIFTS = [3, 1, 6, 2, 5, 4].map((n) => card(n)); // Admin order
const SORTERS = { price_asc: (a, b) => a.price_cents - b.price_cents, price_desc: (a, b) => b.price_cents - a.price_cents, nearest: (a, b) => a.distance_m - b.distance_m };
function collection(slug, q) {
  if (slug === 'ontbijt-op-bed') {
    if (q.radius_km) return { body: { collection: HEADER, gifts: [], total: 0, page: 1, limit: 100 } };
    const list = SORTERS[q.sort] ? [...GIFTS].sort(SORTERS[q.sort]) : GIFTS;
    return { body: { collection: HEADER, gifts: list, total: list.length, page: 1, limit: 100 } };
  }
  if (slug === 'een-cadeau') return { body: { collection: { ...HEADER, slug, description: { nl: null, en: null } }, gifts: [card(1)], total: 1, page: 1, limit: 100 } };
  if (slug === 'leeg') return { body: { collection: { ...HEADER, slug }, gifts: [], total: 0, page: 1, limit: 100 } };
  return { status: 404, body: { error: 'collection_not_found' } };
}

// The Next server fetches the collection itself (generateMetadata / 404); answer it here.
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': '*' };
  const u = new URL(req.url, 'http://x');
  const m = u.pathname.match(/^\/api\/lg\/collections\/([^/]+)$/);
  const r = m ? collection(decodeURIComponent(m[1]), Object.fromEntries(u.searchParams)) : { body: [] };
  res.writeHead(r.status ?? 200, { 'Content-Type': 'application/json', ...cors });
  res.end(JSON.stringify(r.body));
});
await new Promise((resolve, reject) => { api.once('error', reject); api.listen(3001, resolve); });

const T = {
  nl: { count6: '6 cadeaus beschikbaar', count1: '1 cadeau beschikbaar', sort: 'Sorteren', priceAsc: 'Prijs: laag naar hoog', emptyDist: 'Geen cadeaus binnen deze afstand', adjust: 'Locatie of afstand aanpassen', empty: 'Nu geen cadeaus beschikbaar', within: 'Binnen 5 km', notFound: 'Deze collectie is niet beschikbaar' },
  en: { count6: '6 gifts available', count1: '1 gift available', sort: 'Sort', priceAsc: 'Price: low to high', emptyDist: 'No gifts within this distance', adjust: 'Adjust location or distance', empty: 'No gifts available right now', within: 'Within 5 km', notFound: 'This collection is not available' },
};
const ids = (page) => page.getByTestId('collection-gift').evaluateAll((els) => els.map((e) => e.dataset.giftId));

const browser = await launch();
try {
  for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
    for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
      for (const theme of (process.env.THEMES || 'light,dark').split(',')) {
        const tag = `${locale} ${width}px ${theme}`; const L = T[locale];
        const { ctx, page, errs, calls } = await openApp(browser, { width, locale, theme, collection });
        try {
          await page.goto(`${APP}/collections/ontbijt-op-bed`, { waitUntil: 'domcontentloaded', timeout: 180000 });
          await page.getByTestId('collection-grid').waitFor({ timeout: 120000 });
          if (theme === 'dark') ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: dark mode on`);
          const banner = await page.getByTestId('collection-banner').boundingBox();
          ok(banner.height <= (width >= 1024 ? 205 : 175) && banner.height >= 130, `${tag}: compact banner (${banner.height}px)`);
          ok((await page.getByTestId('collection-title').innerText()) === HEADER.name[locale], `${tag}: title`);
          ok((await page.getByTestId('collection-description').innerText()) === HEADER.description[locale], `${tag}: short description`);
          ok(await page.getByTestId('collection-banner').locator('button').count() === 2 && await page.getByTestId('collection-back').count() === 1 && await page.getByTestId('collection-share').count() === 1, `${tag}: only back + share in the banner`);
          ok((await page.getByTestId('collection-cover').getAttribute('src')) === IMG('cover'), `${tag}: cover photo`);
          ok((await page.getByTestId('collection-count').innerText()) === L.count6, `${tag}: count "${await page.getByTestId('collection-count').innerText()}"`);
          let list = await ids(page);
          ok(JSON.stringify(list) === JSON.stringify(GIFTS.map((g) => g.id)) && new Set(list).size === list.length, `${tag}: Ontdek cards in the collection order, no duplicates`);
          ok(await page.locator('[data-testid="collection-gift"] a[href^="/gift/"]').count() >= 6, `${tag}: cards link to the Gift page`);
          ok(await page.locator('a[href="/discover/filters"]').count() === 0 && !/filters/i.test(await page.getByTestId('collection-page').innerText()), `${tag}: no Filters button`);
          ok((await page.getByTestId('collection-location').getAttribute('href')) === '/discover/location', `${tag}: shared location / distance pill`);
          ok(calls.collection.at(-1)?.lat === '52.38' && calls.collection.at(-1)?.sort === 'recommended', `${tag}: asks with the visitor's location (${JSON.stringify(calls.collection.at(-1))})`);
          ok(!/thema|theme/i.test(await page.getByTestId('collection-page').innerText()), `${tag}: no "Thema/Theme" label`);
          ok(await noHScroll(page), `${tag}: no horizontal scroll`);
          if (width === 390) await page.screenshot({ path: `${SHOTS}/collection-${locale}-${theme}.png` });

          // sorting stays inside the collection
          await page.getByTestId('collection-sort').click();
          await page.getByTestId('collection-sort-price_asc').click();
          await page.waitForFunction((want) => [...document.querySelectorAll('[data-testid="collection-gift"]')].map((e) => e.dataset.giftId).join() === want, [...GIFTS].sort(SORTERS.price_asc).map((g) => g.id).join(), { timeout: 15000 }).catch(() => {});
          list = await ids(page);
          ok(calls.collection.at(-1)?.sort === 'price_asc' && JSON.stringify(list) === JSON.stringify([...GIFTS].sort(SORTERS.price_asc).map((g) => g.id)), `${tag}: Sort price low-high within the collection`);
          ok((await page.getByTestId('collection-sort').innerText()).includes(L.priceAsc), `${tag}: sort label shows the choice`);
          ok((await page.getByTestId('collection-count').innerText()) === L.count6, `${tag}: count unchanged by sorting`);

          // the Gift card goes to the normal Gift page (purchase flow)
          if (width === 390 && theme === 'light') {
            await page.locator('[data-testid="collection-gift"] a[href^="/gift/"]').first().click();
            await page.waitForURL('**/gift/**', { timeout: 60000 }).catch(() => {});
            ok(/\/gift\//.test(page.url()), `${tag}: card opens the Gift page (${page.url()})`);
          }
          ok(!errs.length, `${tag}: no page errors (${errs.join(' | ')})`);
        } catch (e) {
          ok(false, `${tag}: ${e.message.split('\n')[0]}`);
          await page.screenshot({ path: `${SHOTS}/error-${locale}-${width}-${theme}.png` }).catch(() => {});
        }
        await ctx.close();
      }
    }

    // distance excludes everything -> "adjust location"; other empty; singular count; 404
    const L = T[locale];
    {
      const { ctx, page } = await openApp(browser, { width: 390, locale, collection });
      await ctx.addInitScript(() => {
        if (sessionStorage.getItem('lg-test-radius')) return;
        sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { radiusKm: 5, referencePoint: { label: 'Haarlem', lat: 52.38, lng: 4.64 } }, version: 4 }));
        sessionStorage.setItem('lg-test-radius', '1');
      });
      await page.goto(`${APP}/collections/ontbijt-op-bed`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.getByTestId('collection-empty').waitFor({ timeout: 60000 }).catch(() => {});
      const txt = await page.getByTestId('collection-empty').innerText().catch(() => '');
      ok((await page.getByTestId('collection-empty').getAttribute('data-reason').catch(() => null)) === 'location' && txt.includes(L.emptyDist) && txt.includes(L.adjust), `${locale}: distance empty state offers "${L.adjust}" (${txt.replace(/\n/g, ' ')})`);
      ok((await page.getByTestId('collection-adjust-location').getAttribute('href').catch(() => null)) === '/discover/location', `${locale}: adjust opens the location / distance sheet`);
      ok((await page.getByTestId('collection-location').innerText()).includes(L.within), `${locale}: pill shows the distance`);
      await ctx.close();
    }
    {
      const { ctx, page } = await openApp(browser, { width: 390, locale, collection });
      await page.goto(`${APP}/collections/leeg`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.getByTestId('collection-empty').waitFor({ timeout: 60000 }).catch(() => {});
      ok((await page.getByTestId('collection-empty').innerText().catch(() => '')).includes(L.empty), `${locale}: clear empty state for other zero results`);
      await page.goto(`${APP}/collections/een-cadeau`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.getByTestId('collection-grid').waitFor({ timeout: 60000 }).catch(() => {});
      ok((await page.getByTestId('collection-count').innerText().catch(() => '')) === L.count1, `${locale}: singular count`);
      ok(await page.getByTestId('collection-description').count() === 0, `${locale}: no description = no empty line`);
      const res = await page.goto(`${APP}/collections/bestaat-niet-${locale}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      ok(res.status() === 404, `${locale}: unknown / inactive collection is a 404 (${res.status()})`);
      await ctx.close();
    }
  }

  // link previews (server-rendered metadata)
  {
    const html = await (await fetch(`${APP}/collections/ontbijt-op-bed`)).text();
    ok(/<title>Ontbijt op bed \| LocalGifts<\/title>/.test(html), 'link preview: title');
    ok(html.includes('property="og:title" content="Ontbijt op bed | LocalGifts"'), 'link preview: og:title');
    ok(html.includes(`property="og:description" content="${HEADER.description.nl}"`), 'link preview: og:description');
    ok(html.includes(`property="og:image" content="${IMG('cover')}"`), 'link preview: og:image = cover');
    ok(/property="og:url" content="[^"]*\/collections\/ontbijt-op-bed"/.test(html), 'link preview: og:url');
  }

  // viewer title + "Bekijk alle cadeaus" open the same collection URL
  for (const which of ['theme-viewer-name', 'theme-post-all']) {
    const { ctx, page } = await openApp(browser, { width: 390, locale: 'nl', collection });
    await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.getByTestId('discover-theme-circle').first().click();
    await page.getByTestId('theme-viewer').waitFor();
    await page.getByTestId(which).click();
    await page.waitForURL('**/collections/ontbijt-op-bed', { timeout: 60000 }).catch(() => {});
    ok(page.url().endsWith('/collections/ontbijt-op-bed'), `viewer ${which} opens the collection (${page.url()})`);
    ok(await page.getByTestId('theme-viewer').count() === 0, `viewer ${which}: viewer gone`);
    await ctx.close();
  }
} finally {
  await browser.close();
  api.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
for (const f of fails) console.log('FAIL', f);
process.exit(fail ? 1 : 0);
