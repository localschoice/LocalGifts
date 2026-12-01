// 30 Nov 2026: nationwide region / location structure (client letter "LocalGifts - Nationwide location structure") + brief 05 header label.
// API mocked (GET /api/lg/regions with an active Regio Haarlem and inactive regions), nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-regions-30nov.mjs
//   1. default selection = the whole active region: header pill "Regio Haarlem" (NL) / "Haarlem Area" (EN); Discover asks the API for
//      area_ids=<Regio Haarlem>, no city_ids; the theme circles follow the region (area_id)
//   2. the location selector (rebuilt 1 Dec, details in verify-location-1dec.mjs): locked regions in NL/EN ("The Hague Area")
//   3. one place -> header "Zandvoort", API city_ids=<Zandvoort>
//   4. Give opens the same selector, Apply stores the selection for Give too
//   5. phone 320 / 375 / 430 + desktop 1280, light + dark: no horizontal scroll, selector fits, no page errors
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/regions-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const HAARLEM_AREA = '0680b788-add2-4f1f-aa46-1a2769379599';
const AMS_AREA = '7a520708-c7d7-4ffb-880f-225322c3f252';
const DH_AREA = 'd051c6f0-9bed-43a8-a3e5-1673cdaaa604';
const P = (id, name, municipality, lat, lng, is_active = true) => ({ id, name, municipality, lat, lng, is_active });
const HAARLEM = P('0ebcf0c1-31b3-47fc-9c02-2dbd8c37747d', 'Haarlem', 'Haarlem', 52.3885, 4.6388);
const ZANDVOORT = P('6cebdd24-ac62-4c19-92c2-cea93773d50f', 'Zandvoort', 'Zandvoort', 52.3595, 4.535);
const BLOEMENDAAL = P('45db5686-e867-4058-b314-17256b7ebcb5', 'Bloemendaal', 'Bloemendaal', 52.3743, 4.5915);
const AERDENHOUT = P('4059bad6-ee32-4459-ab0b-1d636e54fe18', 'Aerdenhout', 'Bloemendaal', 52.363, 4.5909);
const IJMUIDEN = P('8336f9bc-a9bd-4c75-859c-aeb0e8015fcf', 'IJmuiden', 'Velsen', 52.456, 4.5649);
const REGIONS = [
  { id: AMS_AREA, slug: 'amsterdam-area', name_nl: 'Regio Amsterdam', name_en: 'Amsterdam Area', short_name: 'Amsterdam', is_active: false, coordinates: { lat: 52.373, lng: 4.904 },
    places: [P('a0000000-0000-4000-8000-000000000001', 'Amstelveen', 'Amstelveen', 52.30, 4.86), P('a0000000-0000-4000-8000-000000000002', 'Amsterdam', 'Amsterdam', 52.37, 4.90)] },
  { id: DH_AREA, slug: 'the-hague-coast', name_nl: 'Regio Den Haag', name_en: 'The Hague Area', short_name: 'Den Haag', is_active: false, coordinates: { lat: 52.07, lng: 4.29 },
    places: [P('a0000000-0000-4000-8000-000000000003', 'Delft', 'Delft', 52.01, 4.36)] },
  { id: HAARLEM_AREA, slug: 'haarlem-coast', name_nl: 'Regio Haarlem', name_en: 'Haarlem Area', short_name: 'Haarlem', is_active: true, coordinates: { lat: 52.3885, lng: 4.6388 },
    places: [AERDENHOUT, BLOEMENDAAL, HAARLEM, IJMUIDEN, ZANDVOORT] },
];

const browser = await chromium.launch();
async function open({ width, height = 860, locale = 'nl', theme = 'light' }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
  }, { l: locale, th: theme });
  const calls = { gifts: [], places: [], themes: [], match: [], regions: 0 };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const q = Object.fromEntries(url.searchParams);
    if (p === '/api/lg/regions') { calls.regions += 1; return json({ regions: REGIONS }); }
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.3885, lng: 4.6388 });
    if (p === '/api/lg/gifts') { calls.gifts.push(q); return json({ gifts: [], page: 1, limit: 20, total: 0 }); }
    if (p === '/api/lg/places') { calls.places.push(q); return json({ places: [], page: 1, limit: 20, total: 0 }); }
    if (p === '/api/lg/discover/themes') { calls.themes.push(q); return json({ area: null, themes: [] }); }
    if (p === '/api/lg/give/match3' || p === '/api/lg/give/counts3') { calls.match.push(q); return json({ pool: [], results: [], counts: {} }); }
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/business/me') return json({}, 401);
    if (p === '/api/lg/calendar') return json({ occasions: [], personal_dates: [], gifts: [], standalone_gifts: [], days: [] });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs, calls };
}
async function go(page, path) {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(900);
}
const pillText = async (page) => (await page.locator('[data-testid="nav-location-pill"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const last = (list) => list[list.length - 1] ?? {};
const noHScroll = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);
async function openSheet(page) {
  await page.locator('[data-testid="nav-location-pill"]').first().click();
  await page.locator('[data-testid="location-selector"]').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(300);
}
async function applyDiscover(page) {
  await page.getByRole('button', { name: /Locatie toepassen|Apply location/ }).first().click();
  await page.waitForTimeout(900);
}

// 1 Dec 2026: the selector itself was rebuilt (brief #2) - its full acceptance checks live in verify-location-1dec.mjs. This suite keeps
// the 30 Nov region behaviour: default whole region, NL/EN names, API params, one place, Home, Give, layout.
const sel = (page) => page.locator('[data-testid="location-selector"]').first();
async function openSel(page) { await openSheet(page); }

// ── 1-3. Header + Discover + location selector, NL / EN ──────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs, calls } = await open({ width: 390, locale });
  await go(page, '/discover');
  const regionLabel = locale === 'nl' ? 'Regio Haarlem' : 'Haarlem Area';
  ok((await pillText(page)).includes(regionLabel), `${locale}: header shows "${regionLabel}" by default (got "${await pillText(page)}")`);
  ok(calls.regions > 0, `${locale}: regions loaded`);
  const g = last(calls.gifts);
  ok(g.area_ids === HAARLEM_AREA && !g.city_ids, `${locale}: Discover asks for the whole region (area_ids), got ${JSON.stringify(g)}`);
  ok(calls.themes.length === 0 || last(calls.themes).area_id === HAARLEM_AREA, `${locale}: theme circles get the region id`);
  await openSel(page);
  const text = await sel(page).innerText();
  ok(text.includes(locale === 'nl' ? 'Regio Amsterdam' : 'Amsterdam Area') && text.includes(locale === 'nl' ? 'Regio Den Haag' : 'The Hague Area'), `${locale}: locked region names in the locale`);
  ok((await sel(page).locator('[data-testid="loc-locked"]').count()) === 2 && (await sel(page).locator('[data-testid="loc-locked"] button').count()) === 0, `${locale}: inactive regions locked`);
  ok((await sel(page).locator('[data-testid="loc-chip"]').count()) === 5 && (await sel(page).locator('[data-testid="loc-more"]').count()) === 0, `${locale}: nine or fewer places -> all shown, no "More"`);
  await sel(page).locator('[data-testid="loc-entire"]').click();
  await sel(page).locator('[data-testid="loc-chip"][data-place="Zandvoort"]').click();
  await applyDiscover(page);
  ok((await pillText(page)).startsWith('Zandvoort'), `${locale}: one place -> "Zandvoort"`);
  ok(last(calls.gifts).city_ids === ZANDVOORT.id && !last(calls.gifts).area_ids, `${locale}: one place -> city_ids`);
  ok(errs.length === 0, `${locale}: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── Home ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await go(page, '/home');
  ok((await pillText(page)).includes('Regio Haarlem'), 'Home: header "Regio Haarlem"');
  ok(errs.length === 0, `Home: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 4. Give opens the same selector ──────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await go(page, '/give/location');
  ok(await sel(page).isVisible().catch(() => false), 'Give: the shared location selector');
  await sel(page).locator('[data-testid="loc-entire"]').click();
  await sel(page).locator('[data-testid="loc-chip"][data-place="Haarlem"]').click();
  await sel(page).locator('[data-testid="loc-apply"]').click();
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give-answers') || '{}')?.state?.referencePoint ?? null);
  ok(stored?.kind === 'places' && stored.cityIds?.[0] === HAARLEM.id, `Give: Apply stores the place selection (${JSON.stringify(stored)})`);
  ok(errs.length === 0, `Give: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 5. Layout ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 375, 430, 1280]) {
    const { ctx, page, errs } = await open({ width, theme, locale: 'nl' });
    await go(page, '/discover');
    ok(await noHScroll(page), `${theme} ${width}: no horizontal scroll`);
    await openSel(page);
    const box = await sel(page).boundingBox();
    ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${theme} ${width}: selector fits`);
    await page.screenshot({ path: `${SHOTS}/${theme}-${width}-sheet.png` });
    ok(errs.length === 0, `${theme} ${width}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}

await browser.close();
console.log(`\nverify-regions-30nov: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
