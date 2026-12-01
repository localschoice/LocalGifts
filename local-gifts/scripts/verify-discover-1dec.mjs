// Ontdek: categories, subcategories & filters (client brief 1 Dec 2026, #7, pages 13-15). Every API call is mocked in the browser; the mock
// applies the same filter rules as the backend (per-category include / exclude, usage any-of, type, price), so counts are real.
//   - layout NL + EN at 320 / 375 / 390 / 1280 (light; dark at 390): no Discover banner, the four category tiles in ONE row, compact control
//     row "Binnen 10 km" / Filters / Sorteren directly below the tiles, "Aanbevolen voor jou" directly after the subcategory rows, results
//     inside the first screen, no removable category / distance badges, no horizontal scroll
//   - tile + chip states: accent colours, selected = accent border + 9% tint + check + dark label, unselected = light-grey border + accent icon
//   - subcategory rows: one per selected category in tile order, small labels only with several categories, never wrapping, "Alles"/"All",
//     no [SMOKE TEST] label; a chip narrows only its own category, "Alles" restores, deselecting the parent clears its chips
//   - filter panel: no Gelegenheden / Sorteren, read-only category context, preselected subcategories, price slider (existing ranges),
//     Zelf kiezen / Verrassing, the four usage options, red "Toon N cadeaus / 1 cadeau / N plekken / 1 plek" with the real draft count,
//     "Wis filters" (categories + location stay, sort back to default), close without applying keeps Ontdek
//   - the page-14 acceptance check: Winkels + Eten & Drinken + Ervaringen, Delicatessen under Winkels, uncheck Workshops in Filters, apply:
//     results and the button count match, both screens stay in sync, URL carries the filters (reload keeps them)
//   APP=http://localhost:3100 node scripts/verify-discover-1dec.mjs        (WIDTHS=320,375,390,1280 LOCALES=nl,en)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/discover-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
const WIDTHS = (process.env.WIDTHS || '320,375,390,1280').split(',').map(Number);
const LOCALES = (process.env.LOCALES || 'nl,en').split(',');
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const MAIN = { shops: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', eat_drink: '9a3dae7b-2340-4373-bc39-fe41027f59f3', experiences: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', services_care: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8' };
const sub = (id, en, nl) => ({ id, name: en, name_nl: nl, is_active: true });
const SUBS = {
  shops: [sub('s-deli', 'Delicatessen', 'Delicatessen'), sub('s-groc', 'Groceries', 'Boodschappen'), sub('s-flow', 'Flowers & Plants', 'Bloemen & Planten'), sub('s-smoke', '[SMOKE TEST] 1792487367683 Label', null)],
  eat_drink: [sub('s-rest', 'Restaurants', 'Restaurants'), sub('s-lunch', 'Lunch', 'Lunch'), sub('s-cafe', 'Café', 'Café')],
  experiences: [sub('s-act', 'Activities', 'Activiteiten'), sub('s-work', 'Workshops', 'Workshops'), sub('s-day', 'Days Out', 'Dagjes uit')],
  services_care: [sub('s-mass', 'Massage', 'Massage')],
};
const CATS = [['shops', 'Shops', 'Winkels'], ['eat_drink', 'Eat & Drink', 'Eten & Drinken'], ['experiences', 'Experiences', 'Ervaringen'], ['services_care', 'Services & Care', 'Diensten & Zorg']]
  .map(([k, name, nameNl], i) => ({ id: MAIN[k], name, name_nl: nameNl, name_en: name, is_active: true, sort_order: i + 1, subcategories: SUBS[k] }));
const PARENT = Object.fromEntries(Object.entries(SUBS).flatMap(([k, list]) => list.map((s) => [s.id, k])));
// n, category, subcategory, type, price (cents), usage options, location
const G = [
  [1, 'shops', 's-deli', 'offer', 2500, ['on_site'], 'l-deli'], [2, 'shops', 's-deli', 'value', 5000, ['on_site', 'pickup'], 'l-deli'],
  [3, 'shops', 's-groc', 'offer', 1500, ['pickup'], 'l-shop'], [4, 'shops', 's-flow', 'offer', 3500, ['delivery'], 'l-shop'],
  [5, 'eat_drink', 's-rest', 'offer', 4500, ['on_site'], 'l-food'], [6, 'eat_drink', 's-lunch', 'value', 2500, ['on_site', 'pickup'], 'l-food'],
  [7, 'eat_drink', 's-cafe', 'offer', 1000, ['on_site'], 'l-food'], [8, 'eat_drink', null, 'offer', 12000, ['on_site', 'delivery'], 'l-food'],
  [9, 'experiences', 's-act', 'offer', 6000, ['on_site'], 'l-fun'], [10, 'experiences', 's-work', 'offer', 4000, ['on_site'], 'l-fun'],
  [11, 'experiences', 's-work', 'value', 7500, ['at_home'], 'l-fun'], [12, 'experiences', 's-day', 'offer', 9000, ['on_site'], 'l-fun'],
  [13, 'experiences', null, 'offer', 3000, ['on_site'], 'l-fun'], [14, 'services_care', 's-mass', 'offer', 5500, ['on_site'], 'l-spa'],
  [15, 'services_care', 's-mass', 'value', 6000, ['at_home'], 'l-spa'],
].map(([n, cat, s, type, price, usage, loc]) => ({ n, cat, s, type, price, usage, loc }));
const card = (g) => ({ id: `00000000-0000-4000-8000-${String(g.n).padStart(12, '0')}`, type: g.type, title_nl: `Cadeau ${g.n}`, title_en: `Gift ${g.n}`, price_cents: g.price, value_cents: g.price, image_url: null, images: [], location: { id: g.loc, name: `Zaak ${g.loc}`, city: { name: 'Haarlem' } }, availability_state: 'live', rating_count: 0 });

function filterGifts(q) {
  const list = (k) => (q.get(k) ? q.get(k).split(',').filter(Boolean) : []);
  const cats = list('category'); const inc = list('subcategories'); const exc = list('exclude_subcategories'); const usage = list('usage');
  return G.filter((g) => {
    if (cats.length) {
      if (!cats.includes(g.cat)) return false;
      const myInc = inc.filter((id) => PARENT[id] === g.cat); const myExc = exc.filter((id) => PARENT[id] === g.cat);
      if (myInc.length && !myInc.includes(g.s)) return false;
      if (!myInc.length && myExc.includes(g.s)) return false;
    } else if (inc.length && !inc.includes(g.s)) return false;
    if (usage.length && !usage.some((u) => g.usage.includes(u))) return false;
    if (q.get('gift_type') && g.type !== q.get('gift_type')) return false;
    if (q.get('price_min') && g.price < Number(q.get('price_min'))) return false;
    if (q.get('price_max') && g.price > Number(q.get('price_max'))) return false;
    return true;
  });
}

const T = {
  nl: { all: 'Alles', filters: 'Filters', sort: 'Sorteren', rec: 'Aanbevolen voor jou', within: 'Binnen 10 km', shops: 'Winkels', eat: 'Eten & Drinken', exp: 'Ervaringen', deli: 'Delicatessen', work: 'Workshops',
    gifts: (n) => (n === 1 ? 'Toon 1 cadeau' : `Toon ${n} cadeaus`), places: (n) => (n === 1 ? 'Toon 1 plek' : `Toon ${n} plekken`), seeAll: (n) => `Alles bekijken (${n})`, results: (n) => `${n} resultaten`,
    clear: 'Wis filters', price: 'Prijs per gift', type: 'Gift type', choice: 'Zelf kiezen', surprise: 'Verrassing', usage: 'Waar te gebruiken', usages: ['In de zaak', 'Afhalen', 'Bezorging', 'Bij de klant op locatie'], occasion: /Gelegenhe/i, sortWord: /Sorteren/ },
  en: { all: 'All', filters: 'Filters', sort: 'Sort', rec: 'Recommended for you', within: 'Within 10 km', shops: 'Shops', eat: 'Eat & Drink', exp: 'Experiences', deli: 'Delicatessen', work: 'Workshops',
    gifts: (n) => (n === 1 ? 'Show 1 gift' : `Show ${n} gifts`), places: (n) => (n === 1 ? 'Show 1 place' : `Show ${n} places`), seeAll: (n) => `View all (${n})`, results: (n) => `${n} results`,
    clear: 'Clear filters', price: 'Price per gift', type: 'Gift type', choice: 'Choice', surprise: 'Surprise', usage: 'Where to use', usages: ['In store', 'Pickup', 'Delivery', 'At the customer’s location'], occasion: /Occasion/i, sortWord: /^Sort/ },
};
const ACCENT = { shops: [255, 23, 68], eat_drink: [87, 206, 0], experiences: [255, 120, 0], services_care: [0, 168, 239] };
const mix9 = (rgb, bg = [255, 255, 255]) => rgb.map((v, i) => Math.round(v * 0.09 + bg[i] * 0.91));
const parse = (c) => (c?.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const near = (a, b, tol = 4) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= tol);

const browser = await chromium.launch();
async function open({ width, locale = 'nl', theme = 'light', height = 844, seed = {}, themes = false }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th, s }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    const point = { label: 'Haarlem', lat: 52.38, lng: 4.64 };
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: point, defaultReferencePoint: point, ...s }, version: 4 }));
  }, { l: locale, th: theme, s: seed });
  // computed colours can come back as color(srgb ...) for color-mix(): normalise through a canvas pixel
  await ctx.addInitScript(() => { window.__rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }; });
  const calls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (url.pathname.startsWith('/test-img/')) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PNG });
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const q = url.searchParams;
    if (p === '/api/categories') return json(CATS);
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/lg/discover/themes') return json(themes ? { area: { id: 'a', name: { nl: 'Regio Haarlem', en: 'Haarlem region' } }, themes: [{ id: 't1', name: { nl: 'Ontbijt', en: 'Breakfast' }, thumbnail_url: 'http://localhost:3001/test-img/t.png', category: 'eat_drink', posts: [{ id: 'p1', gift_id: card(G[4]).id, photo_url: 'http://localhost:3001/test-img/p.png', business_name: 'Zaak', text_position: 'bottom_left', headline: { nl: 'Kop', en: 'Head' }, description: { nl: null, en: null } }] }] } : { area: null, themes: [] });
    if (p === '/api/lg/gifts') {
      calls.push(Object.fromEntries(q));
      const rows = filterGifts(q);
      const page = Number(q.get('page') || 1); const limit = Number(q.get('limit') || 20);
      return json({ gifts: rows.slice((page - 1) * limit, page * limit).map(card), total: rows.length, page, limit });
    }
    if (p === '/api/lg/places') {
      calls.push({ places: 1, ...Object.fromEntries(q) });
      const rows = filterGifts(q); const locs = [...new Set(rows.map((g) => g.loc))];
      return json({ places: locs.map((id) => ({ id, slug: id, name: `Zaak ${id}`, images: [], city: { name: 'Haarlem' }, eligible_gift_count: rows.filter((g) => g.loc === id).length })), total: locs.length, page: 1, limit: 20 });
    }
    if (p === '/api/business/me') return json({}, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/regions') return json({ regions: [] });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, calls };
}
async function gotoDiscover(page, path = '/discover') {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('discover-cat-shops').waitFor({ timeout: 120000 });
  await page.waitForTimeout(500);
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + window.scrollY, w: r.width, h: r.height, b: r.bottom + window.scrollY, r: r.right }; }, sel);
const lastGifts = (calls) => [...calls].reverse().find((c) => !c.places && c.limit !== '1' && c.sort !== 'newest');
async function pressed(page, id) { return (await page.getByTestId(id).getAttribute('aria-pressed')) === 'true'; }
async function waitText(loc, text, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await loc.innerText().catch(() => '')).trim() === text) return true; await new Promise((r) => setTimeout(r, 100)); } return false; }

// ── 1. Layout per width / locale ───────────────────────────────────────────────────────────────────────────────────────────────────
for (const width of WIDTHS) {
  for (const locale of LOCALES) {
    for (const theme of width === 390 ? ['light', 'dark'] : ['light']) {
      const L = T[locale]; const tag = `${locale} ${width}px ${theme}`;
      const { ctx, page, errs } = await open({ width, locale, theme, seed: { radiusKm: 10 } });
      await gotoDiscover(page);
      ok(await page.getByTestId('discover-banner').count() === 0 && await page.locator('img[src*="discover/banner"], img[srcset*="discover%2Fbanner"]').count() === 0, `${tag}: no Discover banner`);
      const tiles = await page.locator('[data-testid^=discover-cat-]:is(button)').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { y: Math.round(r.top), x: r.left, r: r.right, h: r.height, text: e.innerText.replace(/\s+/g, ' ').trim() }; }));
      ok(tiles.length === 4 && tiles.every((t) => t.y === tiles[0].y), `${tag}: four category tiles in one row (${tiles.map((t) => t.y)})`);
      ok(tiles.every((t) => t.x >= 0 && t.r <= width + 0.5), `${tag}: tiles inside the viewport`);
      if (width < 1024) ok(tiles.every((t) => t.h <= 72), `${tag}: compact tiles (${tiles.map((t) => Math.round(t.h))} px)`);
      ok(JSON.stringify(tiles.map((t) => t.text)) === JSON.stringify([L.shops, L.eat, L.exp, locale === 'nl' ? 'Diensten & Zorg' : 'Services & Care']), `${tag}: tile labels in order (${tiles.map((t) => t.text)})`);
      const controls = await rect(page, '[data-testid=discover-controls]');
      const tileRow = await rect(page, '[data-testid=discover-cat-row]');
      ok(controls && controls.h <= 40, `${tag}: compact control row (${controls?.h})`);
      if (width < 1024) ok(controls && tileRow && controls.y - tileRow.b >= 0 && controls.y - tileRow.b <= 16, `${tag}: control row directly below the tiles (${controls && tileRow ? controls.y - tileRow.b : '?'})`);
      ok((await page.getByTestId('discover-distance').innerText()).includes(L.within), `${tag}: distance pill "${L.within}"`);
      ok((await page.getByTestId('discover-filters').innerText()).trim() === L.filters && (await page.getByTestId('discover-sort').innerText()).trim() === L.sort, `${tag}: Filters + ${L.sort} labels`);
      const rec = page.getByRole('heading', { name: L.rec });
      await rec.waitFor();
      const recBox = await rec.boundingBox();
      ok(recBox && recBox.y < (width >= 1024 ? 700 : 520), `${tag}: "${L.rec}" visible early (${recBox?.y})`);
      if (width < 1024 && recBox && controls) ok(recBox.y - (controls.b - (await page.evaluate(() => window.scrollY))) <= 24, `${tag}: "${L.rec}" right after the controls (${Math.round(recBox.y - controls.b)})`);
      // tile states: unselected light-grey border, accent icon, background = page
      const st = await page.getByTestId('discover-cat-experiences').evaluate((e) => { const s = getComputedStyle(e); return { b: window.__rgb(s.borderTopColor), bw: s.borderTopWidth, bg: window.__rgb(s.backgroundColor), fg: window.__rgb(s.color), icon: window.__rgb(getComputedStyle(e.querySelector('[data-testid=discover-cat-icon]')).color) }; });
      ok(near(parse(st.icon), ACCENT.experiences, 2), `${tag}: unselected tile icon in the accent (${st.icon})`);
      ok(!near(parse(st.b), ACCENT.experiences, 30) && st.bw === '1px', `${tag}: unselected tile light-grey 1px border (${st.b})`);
      const bgPage = theme === 'dark' ? [8, 9, 10] : [255, 255, 255];
      ok(near(parse(st.bg), bgPage, 3), `${tag}: unselected tile background = page (${st.bg})`);
      // select three (out of tile order) -> rows follow the tile order, labels shown
      await page.getByTestId('discover-cat-experiences').click();
      await page.waitForTimeout(250);
      ok(await page.getByTestId('discover-sub-label').count() === 0, `${tag}: one category: chips stand alone, no label`);
      const st1 = await page.getByTestId('discover-cat-experiences').evaluate((e) => { const s = getComputedStyle(e); return { b: window.__rgb(s.borderTopColor), bw: s.borderTopWidth, bg: window.__rgb(s.backgroundColor), fg: window.__rgb(s.color), check: !!e.querySelector('[data-testid=discover-cat-check]') }; });
      ok(near(parse(st1.b), ACCENT.experiences, 2) && st1.bw === '1px', `${tag}: selected tile 1px accent border (${st1.b})`);
      ok(near(parse(st1.bg), mix9(ACCENT.experiences, bgPage), 4), `${tag}: selected tile = 9% accent mixed in (${st1.bg} vs ${mix9(ACCENT.experiences, bgPage)})`);
      ok(st1.check && (theme === 'dark' ? parse(st1.fg)[0] > 200 : parse(st1.fg)[0] < 60), `${tag}: selected tile check mark + dark label (${st1.fg})`);
      await page.getByTestId('discover-cat-shops').click();
      await page.getByTestId('discover-cat-eat_drink').click();
      await page.waitForTimeout(300);
      const labels = await page.getByTestId('discover-sub-label').allInnerTexts();
      ok(JSON.stringify(labels.map((s) => s.trim())) === JSON.stringify([L.shops, L.eat, L.exp]), `${tag}: row labels in tile order (${labels})`);
      const rows = await page.locator('[data-testid^=discover-sub-row-]').evaluateAll((els) => els.map((row) => { const chips = [...row.querySelectorAll('button')]; const tops = chips.map((c) => Math.round(c.getBoundingClientRect().top)); return { one: tops.every((t) => t === tops[0]), texts: chips.map((c) => c.innerText.trim()), h: Math.round(chips[0].getBoundingClientRect().height) }; }));
      ok(rows.length === 3 && rows.every((r) => r.one), `${tag}: every subcategory row is one line (never wraps)`);
      ok(rows.every((r) => r.texts[0] === L.all), `${tag}: first chip "${L.all}" (${rows.map((r) => r.texts[0])})`);
      ok(!rows.some((r) => r.texts.some((x) => /SMOKE/i.test(x))), `${tag}: no [SMOKE TEST] subcategory`);
      ok(rows.every((r) => r.h <= 32), `${tag}: compact chips (${rows.map((r) => r.h)})`);
      ok(rows[0].texts.includes(locale === 'nl' ? 'Bloemen & Planten' : 'Flowers & Plants'), `${tag}: customer-facing subcategory names (${rows[0].texts})`);
      ok(await page.locator('[data-testid^=active-chip-]').count() === 0, `${tag}: no duplicate removable badges`);
      const lastRow = await rect(page, '[data-testid=discover-sub-row-experiences]');
      const recBox2 = await rect(page, '[data-testid=discover-recommended] h2');
      ok(lastRow && recBox2 && recBox2.y - lastRow.b >= 0 && recBox2.y - lastRow.b <= 20, `${tag}: "${L.rec}" directly after the subcategory rows (${lastRow && recBox2 ? Math.round(recBox2.y - lastRow.b) : '?'})`);
      // selected chip = same tint + darker label
      await page.getByTestId('discover-sub-s-deli').click();
      await page.waitForTimeout(250);
      const chip = await page.getByTestId('discover-sub-s-deli').evaluate((e) => { const s = getComputedStyle(e); return { bg: window.__rgb(s.backgroundColor), fg: window.__rgb(s.color), b: window.__rgb(s.borderTopColor) }; });
      ok(near(parse(chip.bg), mix9(ACCENT.shops, bgPage), 4) && near(parse(chip.b), ACCENT.shops, 2), `${tag}: selected chip = accent tint + border (${chip.bg})`);
      const fg = parse(chip.fg);
      ok(theme === 'dark' ? fg[0] > 200 : fg[0] < 200 && fg[0] > 100 && fg[1] < 40, `${tag}: selected chip label = darker readable accent (${chip.fg})`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/discover-${locale}-${width}-${theme}.png` });
      ok(errs.length === 0, `${tag}: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
  }
}

// ── 2. Story row stays above the tiles ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open({ width: 390, themes: true });
  await gotoDiscover(page);
  await page.getByTestId('discover-themes-row').waitFor({ timeout: 20000 }).catch(() => {});
  const row = await rect(page, '[data-testid=discover-themes-row]'); const tiles = await rect(page, '[data-testid=discover-cat-row]');
  ok(row && tiles && row.b <= tiles.y, `story circles above the category tiles (${row?.b} / ${tiles?.y})`);
  await ctx.close();
}

// ── 3. Acceptance check (page 14) + panel, NL and EN ──────────────────────────────────────────────────────────────────────────────
for (const locale of LOCALES) {
  const L = T[locale]; const tag = `acceptance ${locale}`;
  const { ctx, page, errs, calls } = await open({ width: 390, locale });
  await gotoDiscover(page);
  for (const c of ['shops', 'eat_drink', 'experiences']) await page.getByTestId(`discover-cat-${c}`).click();
  await page.getByTestId('discover-sub-s-deli').click();
  await page.waitForTimeout(600);
  ok(await pressed(page, 'discover-sub-s-deli') && !(await pressed(page, 'discover-sub-all-shops')), `${tag}: Delicatessen narrows Winkels`);
  ok(await pressed(page, 'discover-sub-all-eat_drink') && await pressed(page, 'discover-sub-all-experiences'), `${tag}: other categories stay on ${L.all}`);
  const p1 = lastGifts(calls);
  ok(p1?.category === 'shops,eat_drink,experiences' && p1?.subcategories === 's-deli', `${tag}: request carries categories + Delicatessen (${JSON.stringify(p1)})`);
  // Filters panel
  await page.getByTestId('discover-filters').click();
  const panel = page.getByTestId('filters-panel');
  await panel.waitFor();
  await page.waitForTimeout(400);
  const ptext = await panel.innerText();
  ok(!L.occasion.test(ptext), `${tag}: no Gelegenheden in the panel`);
  ok(!L.sortWord.test(ptext.split('\n').filter((x) => x.trim() === L.sort).join('')) && !ptext.split('\n').some((x) => x.trim() === L.sort), `${tag}: Sorteren stays outside the panel`);
  ok(await panel.locator('[data-testid^=filter-context-cat-]').count() === 3 && await panel.locator('[data-testid^=filter-context-cat-] button, [data-testid^=filter-context-cat-] svg').count() === 0, `${tag}: three read-only category context chips`);
  const checked = async (id) => (await page.getByTestId(`filter-sub-${id}`).getAttribute('data-checked')) === 'true';
  ok(await checked('s-deli') && !(await checked('s-groc')) && !(await checked('s-flow')), `${tag}: Winkels preselected: only Delicatessen`);
  ok(await checked('s-rest') && await checked('s-lunch') && await checked('s-cafe') && await checked('s-act') && await checked('s-work') && await checked('s-day'), `${tag}: Eten & Drinken + Ervaringen fully checked`);
  ok(await panel.getByTestId('filter-sub-s-smoke').count() === 0, `${tag}: no [SMOKE TEST] checkbox`);
  ok(ptext.includes(L.price) && ptext.includes(L.type) && ptext.includes(L.choice) && ptext.includes(L.surprise) && ptext.includes(L.usage), `${tag}: price / type / usage sections`);
  ok(L.usages.every((u) => ptext.includes(u)), `${tag}: usage options ${L.usages.join(' / ')}`);
  ok((await page.getByTestId('filter-price-label').innerText()).trim() === '€0 – €100+', `${tag}: price slider over the full range`);
  const apply = page.getByTestId('filter-apply');
  ok(await waitText(apply, L.gifts(11)), `${tag}: count before unchecking = 11 (${await apply.innerText()})`);
  await page.getByTestId('filter-sub-s-work').click();
  ok(!(await checked('s-work')), `${tag}: Workshops unchecked`);
  ok(await waitText(apply, L.gifts(9)), `${tag}: apply button "${L.gifts(9)}" (${await apply.innerText()})`);
  const bg = await apply.evaluate((e) => window.__rgb(getComputedStyle(e).backgroundColor));
  ok(parse(bg)[0] > 180 && parse(bg)[1] < 40, `${tag}: apply button red (${bg})`);
  const ab = await apply.boundingBox(); const vh = page.viewportSize().height;
  ok(ab && ab.y + ab.height <= vh && ab.y > vh - 160, `${tag}: apply button fixed at the bottom (${ab?.y})`);
  await page.screenshot({ path: `${SHOTS}/panel-${locale}.png` });
  await apply.click();
  await panel.waitFor({ state: 'detached' });
  await page.waitForTimeout(700);
  ok(await pressed(page, 'discover-sub-s-act') && await pressed(page, 'discover-sub-s-day') && !(await pressed(page, 'discover-sub-s-work')) && !(await pressed(page, 'discover-sub-all-experiences')), `${tag}: Ontdek shows Ervaringen without Workshops`);
  ok(await pressed(page, 'discover-sub-s-deli') && await pressed(page, 'discover-sub-all-eat_drink'), `${tag}: Delicatessen + all Eten & Drinken kept`);
  const p2 = lastGifts(calls);
  ok(p2?.exclude_subcategories === 's-work' && p2?.subcategories === 's-deli', `${tag}: request excludes Workshops (${JSON.stringify(p2)})`);
  ok(page.url().includes('exclude_subcategories=s-work') && page.url().includes('subcategories=s-deli'), `${tag}: URL carries the filters`);
  const seeAll = page.getByTestId('discover-recommended-see-all');
  ok(await waitText(seeAll, L.seeAll(9)), `${tag}: "${L.seeAll(9)}" matches the button count (${await seeAll.innerText()})`);
  await seeAll.click();
  await page.waitForTimeout(800);
  ok((await page.getByTestId('discover-results-count').innerText()).trim() === L.results(9), `${tag}: ${L.results(9)}`);
  const titles = await page.locator('a[href^="/gift/"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href')))]);
  ok(titles.length === 9, `${tag}: 9 Gifts shown (${titles.length})`);
  const want = G.filter((g) => (g.cat === 'shops' && g.s === 's-deli') || g.cat === 'eat_drink' || (g.cat === 'experiences' && g.s !== 's-work')).map((g) => `/gift/${card(g).id}`).sort();
  ok(JSON.stringify(titles.sort()) === JSON.stringify(want), `${tag}: exactly Delicatessen + all Eten & Drinken + experiences without Workshops`);
  // reopen: still in sync
  await page.getByTestId('discover-filters').click();
  await page.getByTestId('filters-panel').waitFor();
  await page.waitForTimeout(300);
  ok(!(await checked('s-work')) && await checked('s-act') && await checked('s-deli') && !(await checked('s-groc')), `${tag}: panel reopened in sync with Ontdek`);
  ok(await waitText(page.getByTestId('filter-apply'), L.gifts(9)), `${tag}: reopened count = 9`);
  // closing without applying keeps Ontdek
  await page.getByTestId('filter-sub-s-groc').click();
  await page.keyboard.press('Escape');
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  ok(!(await pressed(page, 'discover-sub-s-groc')), `${tag}: closing without applying changes nothing`);
  // reload keeps everything (URL + session)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('discover-sub-s-deli').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  ok(await pressed(page, 'discover-sub-s-deli') && !(await pressed(page, 'discover-sub-s-work')) && await pressed(page, 'discover-sub-s-act'), `${tag}: reload keeps the choices`);
  ok(errs.length === 0, `${tag}: no page errors (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close();
}

// ── 4. Chip rules, Wis filters, counts per tab, usage / type / price ──────────────────────────────────────────────────────────────
for (const locale of LOCALES) {
  const L = T[locale]; const tag = `rules ${locale}`;
  const { ctx, page, errs, calls } = await open({ width: 375, locale });
  await gotoDiscover(page);
  await page.getByTestId('discover-cat-experiences').click();
  await page.getByTestId('discover-sub-s-work').click();
  await page.getByTestId('discover-sub-s-act').click();
  ok(await pressed(page, 'discover-sub-s-work') && await pressed(page, 'discover-sub-s-act'), `${tag}: several chips in one category`);
  await page.getByTestId('discover-sub-all-experiences').click();
  await page.waitForTimeout(300);
  ok(await pressed(page, 'discover-sub-all-experiences') && !(await pressed(page, 'discover-sub-s-work')), `${tag}: "${L.all}" restores the whole category`);
  await page.getByTestId('discover-cat-shops').click();
  await page.getByTestId('discover-sub-s-deli').click();
  await page.getByTestId('discover-cat-shops').click(); // deselect parent
  await page.waitForTimeout(400);
  // the resulting query (experiences, no chips) was already fetched after "Alles" above and comes from the query cache, so check the
  // state in the URL plus that such a request exists, not the newest request
  const subUrl = new URL(page.url()).searchParams;
  ok(await page.getByTestId('discover-sub-row-shops').count() === 0 && subUrl.get('category') === 'experiences' && ![...subUrl.keys()].some((k) => /^sub/.test(k))
    && calls.some((c) => c.category === 'experiences' && !c.subcategories && !c.places), `${tag}: deselecting the parent clears its chips (${page.url()})`);
  await page.getByTestId('discover-cat-shops').click();
  await page.waitForTimeout(300);
  ok(await pressed(page, 'discover-sub-all-shops'), `${tag}: re-selected category starts on "${L.all}"`);
  // sort, then Wis filters resets sort + panel refinements, categories + location stay
  await page.getByTestId('discover-sort').click();
  await page.getByRole('button', { name: locale === 'nl' ? 'Prijs: laag naar hoog' : 'Price: low to high' }).click().catch(async () => { await page.locator('button', { hasText: /Prijs|Price/ }).first().click(); });
  await page.waitForTimeout(300);
  await page.getByTestId('discover-filters').click();
  await page.getByTestId('filters-panel').waitFor();
  await page.getByTestId('filter-sub-s-groc').click(); // shops: all -> exclude Boodschappen
  await page.getByTestId('filter-type-value').click();
  await page.getByTestId('filter-usage-pickup').click(); // all -> without pickup
  const apply = page.getByTestId('filter-apply');
  // shops+experiences, without Boodschappen, value only, usage on_site/delivery/at_home: g11 (at_home value) -> 1 gift... g2 (value, on_site) also
  const expected = G.filter((g) => ['shops', 'experiences'].includes(g.cat) && g.s !== 's-groc' && g.type === 'value' && g.usage.some((u) => u !== 'pickup')).length;
  ok(await waitText(apply, L.gifts(expected)), `${tag}: draft count for type + usage = ${expected} (${await apply.innerText()})`);
  await apply.click();
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  const p = lastGifts(calls);
  ok(p?.gift_type === 'value' && p?.usage === 'on_site,delivery,at_home' && p?.exclude_subcategories === 's-groc', `${tag}: applied type / usage / exclusion (${JSON.stringify(p)})`);
  ok((await page.getByTestId('discover-filters-count').innerText()).trim() === '2', `${tag}: Filters shows 2 active refinements`);
  await page.getByTestId('discover-filters').click();
  await page.getByTestId('filters-panel').waitFor();
  await page.getByTestId('filter-clear').click();
  ok(await waitText(apply, L.gifts(G.filter((g) => ['shops', 'experiences'].includes(g.cat)).length)), `${tag}: Wis filters restores all subcategories of the selected categories (${await apply.innerText()})`);
  ok(await page.getByTestId('filter-context-cat-shops').count() === 1 && await page.getByTestId('filter-context-cat-experiences').count() === 1, `${tag}: categories stay after Wis filters`);
  await apply.click();
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  await page.waitForTimeout(400);
  ok((await page.getByTestId('discover-sort').innerText()).trim() === L.sort, `${tag}: Wis filters resets sorting to the default`);
  ok(await pressed(page, 'discover-cat-shops') && await pressed(page, 'discover-cat-experiences'), `${tag}: categories still selected`);
  ok(await page.getByTestId('discover-filters-count').count() === 0, `${tag}: no active refinements left`);
  // 1 cadeau / 1 plek / N plekken
  await page.getByTestId('discover-cat-shops').click(); await page.getByTestId('discover-cat-experiences').click();
  await page.getByTestId('discover-cat-services_care').click();
  await page.getByTestId('discover-filters').click(); await page.getByTestId('filters-panel').waitFor();
  await page.getByTestId('filter-type-value').click();
  ok(await waitText(apply, L.gifts(1)), `${tag}: "${L.gifts(1)}" (${await apply.innerText()})`);
  // price slider: max to €50 (keyboard) -> 0 Surprise/Choice Massage under €50 -> "Toon 0 cadeaus"
  await page.getByTestId('filter-type-value').click();
  await page.getByTestId('filter-price-max').locator('input').focus().catch(() => page.getByTestId('filter-price-max').focus());
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  ok((await page.getByTestId('filter-price-label').innerText()).trim() === '€0 – €50', `${tag}: price slider uses the existing ranges (${await page.getByTestId('filter-price-label').innerText()})`);
  ok(await waitText(apply, L.gifts(0)), `${tag}: price narrows the count (${await apply.innerText()})`);
  await page.keyboard.press('Escape');
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  await page.goto(`${APP}/discover/places`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('discover-filters').waitFor({ timeout: 60000 });
  await page.getByTestId('discover-filters').click(); await page.getByTestId('filters-panel').waitFor();
  ok(await waitText(page.getByTestId('filter-apply'), L.places(1)), `${tag}: "${L.places(1)}" (${await page.getByTestId('filter-apply').innerText()})`);
  ok(await page.getByTestId('filter-price').count() === 0 && await page.getByTestId('filter-type').count() === 0, `${tag}: Plekken: no Gift-only filters`);
  await page.keyboard.press('Escape');
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  await page.getByTestId('discover-cat-eat_drink').click();
  await page.waitForTimeout(300);
  await page.getByTestId('discover-filters').click(); await page.getByTestId('filters-panel').waitFor();
  ok(await waitText(page.getByTestId('filter-apply'), L.places(2)), `${tag}: "${L.places(2)}" (${await page.getByTestId('filter-apply').innerText()})`);
  await page.keyboard.press('Escape');
  // distance pill opens the shared location selector
  await page.getByTestId('filters-panel').waitFor({ state: 'detached' });
  await page.getByTestId('discover-distance').click();
  await page.waitForURL('**/discover/location**', { timeout: 30000 }).catch(() => {});
  ok(page.url().includes('/discover/location'), `${tag}: distance pill opens the location selector (${page.url()})`);
  ok(errs.length === 0, `${tag}: no page errors (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close();
}

// ── 5. Old links keep working (backward compatible URL sync) ─────────────────────────────────────────────────────────────────────
{
  const { ctx, page, calls } = await open({ width: 390 });
  await gotoDiscover(page, '/discover?category=eat_drink&subcategories=s-lunch&gift_type=offer&price_max=5000');
  await page.waitForTimeout(800);
  ok(await pressed(page, 'discover-cat-eat_drink') && await pressed(page, 'discover-sub-s-lunch'), 'old link: category + subcategory restored');
  const p = lastGifts(calls);
  ok(p?.category === 'eat_drink' && p?.subcategories === 's-lunch' && p?.gift_type === 'offer' && p?.price_max === '5000', `old link: params forwarded (${JSON.stringify(p)})`);
  await ctx.close();
}

await browser.close();
console.log(`\nverify-discover-1dec: ${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map((f) => ` - ${f}`).join('\n')); process.exit(1); }
