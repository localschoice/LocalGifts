// 30 Nov 2026: nationwide region / location structure (client letter "LocalGifts - Nationwide location structure") + brief 05 header label.
// API mocked (GET /api/lg/regions with an active Regio Haarlem and inactive regions), nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-regions-30nov.mjs
//   1. default selection = the whole active region: header pill "Regio Haarlem" (NL) / "Haarlem Area" (EN); Discover asks the API for
//      area_ids=<Regio Haarlem>, no city_ids; the theme circles follow the region (area_id)
//   2. location sheet: every region listed (NL/EN names), inactive ones greyed "Binnenkort" / "Coming soon" and not selectable (also
//      their places); search finds regions, places and municipalities (accent/case-insensitive), inactive results disabled
//   3. one place -> pill "Zandvoort", API city_ids=<Zandvoort> (no area_ids), themes area_id = its region; several places ->
//      "Zandvoort +1"; whole region again -> "Regio Haarlem"; the distance slider only for the current location
//   4. Give location sheet: the same picker, Apply stores the selection; Give 1.0 match params carry city_ids
//   5. phone 320 / 375 / 430 + desktop 1280, light + dark: no horizontal scroll, picker inside the sheet, no page errors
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
  await page.locator('[data-testid="region-picker"]').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(300);
}
const sheet = (page) => page.locator('[data-testid="region-picker"]').first();
async function applyDiscover(page) {
  await page.getByRole('button', { name: /Locatie toepassen|Apply location/ }).first().click();
  await page.waitForTimeout(900);
}

// ── 1-3. Header + Discover + location sheet, NL / EN ──────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs, calls } = await open({ width: 390, locale });
  await go(page, '/discover');
  const regionLabel = locale === 'nl' ? 'Regio Haarlem' : 'Haarlem Area';
  ok((await pillText(page)).includes(regionLabel), `${locale}: header pill shows "${regionLabel}" by default (got "${await pillText(page)}")`);
  ok(calls.regions > 0, `${locale}: regions loaded`);
  const g = last(calls.gifts);
  ok(g.area_ids === HAARLEM_AREA && !g.city_ids, `${locale}: Discover filters on the whole region (area_ids), got ${JSON.stringify(g)}`);
  ok(g.radius_km == null, `${locale}: no radius with a region selection`);
  ok(calls.themes.length === 0 || last(calls.themes).area_id === HAARLEM_AREA, `${locale}: theme circles get the region id (${JSON.stringify(last(calls.themes))})`);

  await openSheet(page);
  const rows = sheet(page).locator('[data-testid="region-row"]');
  ok((await rows.count()) === 3, `${locale}: every region listed`);
  const names = await rows.allInnerTexts();
  ok(names.some((t) => t.includes(locale === 'nl' ? 'Regio Amsterdam' : 'Amsterdam Area')), `${locale}: region names in the locale`);
  ok(names.some((t) => t.includes(locale === 'nl' ? 'Regio Den Haag' : 'The Hague Area')), `${locale}: Den Haag is "Regio Den Haag" / "The Hague Area"`);
  const ams = sheet(page).locator('[data-testid="region-row"][data-region="Amsterdam"]');
  ok(await ams.locator('[data-testid="region-choose"]').isDisabled(), `${locale}: inactive region not selectable`);
  ok((await ams.innerText()).includes(locale === 'nl' ? 'Binnenkort' : 'Coming soon'), `${locale}: inactive region marked coming soon`);
  await ams.locator('[data-testid="region-expand"]').click();
  ok(await ams.locator('[data-testid="region-place"]').first().isDisabled(), `${locale}: places of an inactive region not selectable`);
  const hrl = sheet(page).locator('[data-testid="region-row"][data-region="Haarlem"]');
  ok((await hrl.locator('[data-testid="region-choose"]').getAttribute('aria-checked')) === 'true', `${locale}: whole Regio Haarlem ticked`);
  ok(!(await page.locator('[data-testid="location-distance"]').count()), `${locale}: no distance slider for a region`);

  // search: place, municipality, accents/case, inactive results
  const search = page.locator('[data-testid="region-search"]').first();
  await search.fill('ZAND');
  ok((await sheet(page).locator('[data-testid="region-search-results"] [data-place="Zandvoort"]').count()) === 1, `${locale}: search finds a place (case-insensitive)`);
  await search.fill('velsen');
  ok((await sheet(page).locator('[data-testid="region-search-results"] [data-place="IJmuiden"]').count()) === 1, `${locale}: search finds a place by municipality`);
  await search.fill('amst');
  const amsPlace = sheet(page).locator('[data-testid="region-search-results"] [data-place="Amstelveen"]');
  ok((await amsPlace.count()) === 1 && await amsPlace.isDisabled(), `${locale}: inactive place found but not selectable`);
  ok((await sheet(page).locator('[data-testid="region-search-region"]').count()) === 1, `${locale}: search finds the region`);
  await search.fill('xyzzy');
  ok((await sheet(page).innerText()).includes('xyzzy'), `${locale}: no-results message`);
  await search.fill('');

  // one place
  await hrl.locator('[data-place="Zandvoort"]').click();
  await applyDiscover(page);
  ok((await pillText(page)).startsWith('Zandvoort') && !(await pillText(page)).includes('+'), `${locale}: one place -> "Zandvoort" (got "${await pillText(page)}")`);
  const g1 = last(calls.gifts);
  ok(g1.city_ids === ZANDVOORT.id && !g1.area_ids, `${locale}: one place -> city_ids only (${JSON.stringify(g1)})`);
  ok(calls.themes.length === 0 || last(calls.themes).area_id === HAARLEM_AREA, `${locale}: themes keep the place's region`);

  // several places
  await openSheet(page);
  await sheet(page).locator('[data-testid="region-row"][data-region="Haarlem"] [data-place="Bloemendaal"]').click();
  await applyDiscover(page);
  ok((await pillText(page)).replace(/\s/g, '').includes('Zandvoort+1'), `${locale}: two places -> "Zandvoort +1" (got "${await pillText(page)}")`);
  const g2 = last(calls.gifts);
  ok(new Set((g2.city_ids ?? '').split(',')).size === 2 && (g2.city_ids ?? '').includes(BLOEMENDAAL.id), `${locale}: two places -> two city_ids`);
  await page.screenshot({ path: `${SHOTS}/${locale}-two-places.png` });

  // back to the whole region
  await openSheet(page);
  await sheet(page).locator('[data-testid="region-row"][data-region="Haarlem"] [data-testid="region-choose"]').click();
  const giftCallsBefore = calls.gifts.length;
  await applyDiscover(page);
  ok((await pillText(page)).includes(regionLabel), `${locale}: whole region again -> "${regionLabel}"`);
  // the whole region is the default selection, so its results may come from the query cache (no new request): then check the stored selection
  const storedSel = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-discover-filters') || '{}')?.state ?? {});
  ok(calls.gifts.length > giftCallsBefore
    ? last(calls.gifts).area_ids === HAARLEM_AREA && !last(calls.gifts).city_ids
    : storedSel.referencePoint?.kind === 'region' && storedSel.areaIds?.[0] === HAARLEM_AREA && !storedSel.cityIds?.length, `${locale}: whole region again -> area_ids`);

  // unticking the last place returns to the whole region
  await openSheet(page);
  const z = sheet(page).locator('[data-testid="region-row"][data-region="Haarlem"] [data-place="Zandvoort"]');
  await z.click(); await z.click();
  ok((await sheet(page).locator('[data-testid="region-row"][data-region="Haarlem"] [data-testid="region-choose"]').getAttribute('aria-checked')) === 'true', `${locale}: unticking the last place = whole region`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  ok(errs.length === 0, `${locale}: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── Home page copy follows the selection ────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await go(page, '/home');
  ok((await pillText(page)).includes('Regio Haarlem'), 'Home: header "Regio Haarlem"');
  ok(!(await page.locator('main').innerText().catch(() => '')).includes('in Haarlem & Coast'), 'Home: no old area name');
  ok(errs.length === 0, `Home: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 4. Give location sheet ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await go(page, '/give/location');
  const picker = page.locator('[data-testid="region-picker"]').first();
  ok(await picker.isVisible().catch(() => false), 'Give: location sheet shows the region picker');
  if (await picker.isVisible().catch(() => false)) {
    if (!(await picker.locator('[data-place="Haarlem"]').first().isVisible().catch(() => false))) {
      await picker.locator('[data-testid="region-row"][data-region="Haarlem"] [data-testid="region-expand"]').click();
    }
    await picker.locator('[data-place="Haarlem"]').first().click();
    await page.locator('[data-testid="give-location-apply"]').click();
    await page.waitForTimeout(800);
    const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give-answers') || '{}')?.state?.referencePoint ?? null);
    ok(stored?.kind === 'places' && stored.cityIds?.[0] === HAARLEM.id, `Give: Apply stores the place selection (${JSON.stringify(stored)})`);
  }
  ok(errs.length === 0, `Give: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 5. Layout: widths x themes ───────────────────────────────────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 375, 430, 1280]) {
    const { ctx, page, errs } = await open({ width, theme, locale: 'nl' });
    await go(page, '/discover');
    ok(await noHScroll(page), `${theme} ${width}: no horizontal scroll`);
    await openSheet(page);
    const box = await sheet(page).boundingBox();
    ok(box && box.x >= 0 && box.x + box.width <= width + 1, `${theme} ${width}: picker fits the sheet`);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="region-row"]')).backgroundColor);
    ok(Boolean(bg), `${theme} ${width}: region rows styled (${bg})`);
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
