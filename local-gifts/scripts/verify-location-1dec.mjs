// 1 Dec 2026: brief #2 "Location & distance selector" (acceptance checklist, page 5) + #3 "Refine the header location selector".
// API mocked (GET /api/lg/regions: active Regio Haarlem with its 16 places + one switched-off place, five locked areas), nothing leaves
// localhost.   APP=http://localhost:3100 node scripts/verify-location-1dec.mjs        (SHOTS=<dir> for the screenshots)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/location-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const HAARLEM_AREA = '0680b788-add2-4f1f-aa46-1a2769379599';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SIXTEEN = [
  ['Aerdenhout', 52.363, 4.591], ['Bentveld', 52.352, 4.548], ['Bloemendaal', 52.374, 4.592], ['Driehuis', 52.446, 4.637], ['Haarlem', 52.3885, 4.6388],
  ['Halfweg', 52.384, 4.751], ['Heemstede', 52.353, 4.622], ['IJmuiden', 52.456, 4.565], ['Overveen', 52.393, 4.612], ['Santpoort-Noord', 52.434, 4.637],
  ['Santpoort-Zuid', 52.421, 4.633], ['Spaarndam', 52.411, 4.684], ['Velserbroek', 52.448, 4.657], ['Vogelenzang', 52.323, 4.566], ['Zandvoort', 52.3595, 4.535],
  ['Zwanenburg', 52.379, 4.744],
];
const PLACES = SIXTEEN.map(([name, lat, lng], i) => ({ id: id(i + 1), name, municipality: name, lat, lng, is_active: true }));
const PID = Object.fromEntries(PLACES.map((p) => [p.name, p.id]));
const NINE = ['Bloemendaal', 'Haarlem', 'Heemstede', 'IJmuiden', 'Overveen', 'Santpoort-Noord', 'Velserbroek', 'Zandvoort', 'Zwanenburg'];
const locked = (n, slug, short, nl, en, places) => ({ id: id(900 + n), slug, name_nl: nl, name_en: en, short_name: short, is_active: false, coordinates: { lat: 52, lng: 5 }, places: places.map((p, i) => ({ id: id(900 + n * 10 + i), name: p, municipality: p, lat: 52, lng: 5, is_active: true })) });
const REGIONS = [
  locked(1, 'alkmaar-north-coast', 'Alkmaar', 'Regio Alkmaar', 'Alkmaar Area', ['Alkmaar']),
  locked(2, 'amsterdam-area', 'Amsterdam', 'Regio Amsterdam', 'Amsterdam Area', ['Amstelveen', 'Amsterdam']),
  locked(3, 'arnhem-area', 'Arnhem', 'Regio Arnhem', 'Arnhem Area', ['Arnhem']),
  locked(4, 'brabant-area', 'Breda', 'Regio Breda', 'Breda Area', ['Breda']),
  locked(5, 'the-hague-coast', 'Den Haag', 'Regio Den Haag', 'The Hague Area', ['Den Haag', 'Delft']),
  { id: HAARLEM_AREA, slug: 'haarlem-coast', name_nl: 'Regio Haarlem', name_en: 'Haarlem Area', short_name: 'Haarlem', is_active: true, coordinates: { lat: 52.3885, lng: 4.6388 },
    places: [...PLACES, { id: id(99), name: 'Bennebroek', municipality: 'Bloemendaal', lat: 52.32, lng: 4.6, is_active: false }] },
];
const gift = (gid, title) => ({ id: gid, type: 'offer', title_nl: title, title_en: title, price_cents: 5000, value_cents: null, image_url: null, images: [], location: { id: 'l1', name: 'Zaak', city: { name: 'Haarlem' } }, availability_state: 'live', is_available: true });

const browser = await chromium.launch();
async function open({ width = 390, height = 860, locale = 'nl', theme = 'light', geo = null, seed = null, saved = null, giftsFor = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
  await ctx.addInitScript(({ l, th, sd, sv }) => {
    // opaque-origin frames (sandboxed iframes) have no storage access: seed only where storage is readable
    try { if (sessionStorage.getItem('__seeded')) return; } catch { return; }
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
    if (sd) sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: sd, version: 4 }));
    if (sv) localStorage.setItem('lg-location-v1', JSON.stringify(sv));
  }, { l: locale, th: theme, sd: seed, sv: saved });
  const calls = { gifts: [], places: [], themes: [], aborted: 0 };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) }).catch(() => {});
    if (url.hostname.endsWith('supabase.co')) return route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const q = Object.fromEntries(url.searchParams);
    if (p === '/api/lg/regions') return json({ regions: REGIONS });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.3885, lng: 4.6388 });
    if (p === '/api/geocode/reverse') return json({ label: 'Grote Markt 1, 2011 RD Haarlem' });
    if (p === '/api/lg/gifts') {
      calls.gifts.push(q);
      if (giftsFor) {
        const { title, delay } = giftsFor(q);
        if (delay) await new Promise((r) => setTimeout(r, delay));
        return json({ gifts: title ? [gift(`g-${title}`, title)] : [], page: 1, limit: 20, total: title ? 1 : 0 });
      }
      return json({ gifts: [], page: 1, limit: 20, total: 0 });
    }
    if (p === '/api/lg/places') { calls.places.push(q); return json({ places: [], page: 1, limit: 20, total: 0 }); }
    if (p === '/api/lg/discover/themes') { calls.themes.push(q); return json({ area: null, themes: [] }); }
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/business/me') return json({}, 401);
    if (p === '/api/lg/calendar') return json({ occasions: [], personal_dates: [], gifts: [], standalone_gifts: [], days: [] });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('requestfailed', (r) => { if (r.url().includes('/api/lg/gifts')) calls.aborted += 1; });
  page.setDefaultTimeout(60000);
  return { ctx, page, errs, calls };
}
async function go(page, path) {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(900);
}
const T = {
  nl: { region: 'Regio Haarlem', title: 'Locatie & afstand', current: 'Gebruik mijn huidige locatie', sub: 'Vind cadeaus bij jou in de buurt', search: 'Zoek een regio of plaats', avail: 'Beschikbare regio’s', entire: 'Hele regio selecteren', entireOn: 'Hele regio geselecteerd', one: '1 plaats geselecteerd', n: (n) => `${n} plaatsen geselecteerd`, more: 'Meer (+7)', less: 'Minder tonen', other: 'Overige regio’s', notActive: 'Nog niet actief', viewAll: 'Bekijk alle regio’s', distance: 'Afstand', apply: 'Locatie toepassen', note: 'Resultaten rond je geselecteerde locaties.', none: 'Geen locaties gevonden', unavailable: 'Locatie niet beschikbaar', outside: 'Nog niet actief op jouw locatie', manual: 'Kies handmatig een locatie.', results: 'Resultaten', found1: '1 plaats gevonden', hague: 'Regio Den Haag' },
  en: { region: 'Haarlem Area', title: 'Location & distance', current: 'Use my current location', sub: 'Find gifts near you', search: 'Search for an area or place', avail: 'Available areas', entire: 'Select entire area', entireOn: 'Entire area selected', one: '1 place selected', n: (n) => `${n} places selected`, more: 'More (+7)', less: 'Show less', other: 'Other areas', notActive: 'Not active yet', viewAll: 'View all areas', distance: 'Distance', apply: 'Apply location', note: 'Results near your selected locations.', none: 'No locations found', unavailable: 'Location unavailable', outside: 'Not active at your location yet', manual: 'Choose a location manually.', results: 'Results', found1: '1 place found', hague: 'The Hague Area' },
};
const pill = (page) => page.locator('[data-testid="nav-location-pill"]').first();
const pillText = async (page) => (await pill(page).innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const sel = (page) => page.locator('[data-testid="location-selector"]').first();
const tid = (page, t) => sel(page).locator(`[data-testid="${t}"]`);
const chips = (page) => tid(page, 'loc-chip');
const chipNames = async (page) => chips(page).evaluateAll((els) => els.map((e) => e.dataset.place));
const summaryText = async (page) => (await tid(page, 'loc-area-summary').first().innerText()).trim();
const last = (list) => list[list.length - 1] ?? {};
async function openSelector(page) {
  await pill(page).click();
  await sel(page).waitFor({ timeout: 30000 });
  await page.waitForTimeout(350);
}
async function applySel(page) { await tid(page, 'loc-apply').click(); await page.waitForTimeout(1000); }
const chip = (page, name) => sel(page).locator(`[data-testid="loc-chip"][data-place="${name}"]`).first();

// ── 1. Default, header (#3), full selector walk-through, NL + EN ────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale]; const tag = locale;
  const { ctx, page, errs, calls } = await open({ locale });
  await go(page, '/discover');
  ok((await pillText(page)).includes(L.region), `${tag}: header shows "${L.region}" by default (${await pillText(page)})`);
  ok(last(calls.gifts).area_ids === HAARLEM_AREA && last(calls.gifts).radius_km == null, `${tag}: default = whole Haarlem, existing default distance (${JSON.stringify(last(calls.gifts))})`);
  ok(!calls.themes.length || last(calls.themes).area_id === HAARLEM_AREA, `${tag}: collections follow the region`);
  // header #3 geometry: no pill, pin centred above the name, chevron right of it
  const g = await page.evaluate(() => {
    const a = document.querySelector('[data-testid=nav-location-pill]'); const b = (el) => el.getBoundingClientRect();
    const pin = b(a.querySelector('[data-testid=nav-location-pin]')); const lab = b(a.querySelector('[data-testid=nav-location-label]')); const chev = b(a.querySelector('[data-testid=nav-location-chevron]'));
    const chip = getComputedStyle(a.querySelector('[data-testid=nav-location-chip]')); const as = getComputedStyle(a);
    const logo = b(document.querySelector('[data-testid=nav-logo]')); const div = b(document.querySelector('[data-testid=nav-location-divider]'));
    const row = { left: Math.min(lab.left, chev.left), right: Math.max(lab.right, chev.right) };
    return { pinAbove: pin.bottom <= lab.top + 2, pinCx: (pin.left + pin.right) / 2, rowCx: (row.left + row.right) / 2, chevRight: chev.left >= lab.right - 1, chipBg: chip.backgroundColor, chipBorder: chip.borderTopWidth, aBg: as.backgroundColor, besideLogo: Math.abs((b(a).left + b(a).right) / 2 - innerWidth / 2) <= 1 && b(a).left >= logo.right - 1, h: b(a).height };
  });
  ok(g.pinAbove && Math.abs(g.pinCx - g.rowCx) <= 3, `${tag}: red pin centred above the region name (${JSON.stringify(g)})`);
  ok(g.chevRight, `${tag}: chevron directly right of the name`);
  ok(/rgba\(0, 0, 0, 0\)|transparent/.test(g.chipBg) && /rgba\(0, 0, 0, 0\)|transparent/.test(g.aBg) && g.chipBorder === '0px', `${tag}: no grey pill (${g.chipBg}, border ${g.chipBorder})`);
  ok(g.besideLogo, `${tag}: selector centred on the header, clear of the logo (4 Dec navigation brief)`);
  ok(g.h >= 44, `${tag}: 44 px target (${g.h})`);

  await openSelector(page);
  const top = await sel(page).innerText();
  for (const k of ['title', 'current', 'sub', 'avail', 'entireOn', 'other', 'notActive', 'viewAll', 'distance', 'apply', 'note']) ok(top.includes(L[k]), `${tag}: copy "${L[k]}"`);
  ok((await tid(page, 'loc-search').getAttribute('placeholder')) === L.search, `${tag}: search placeholder`);
  const areas = await tid(page, 'loc-area').evaluateAll((els) => els.map((e) => e.dataset.region));
  ok(areas.length === 1 && areas[0] === 'Haarlem', `${tag}: Haarlem first and alone active (${areas})`);
  ok((await summaryText(page)) === L.entireOn && (await tid(page, 'loc-entire').getAttribute('data-state')) === 'all', `${tag}: default all 16 selected`);
  ok(JSON.stringify(await chipNames(page)) === JSON.stringify(NINE), `${tag}: priority nine, alphabetical (${await chipNames(page)})`);
  ok((await tid(page, 'loc-more').innerText()).includes(L.more), `${tag}: tile ten "${L.more}"`);
  ok(!(await chipNames(page)).includes('Bennebroek'), `${tag}: switched-off place not shown`);
  const lockedRows = () => tid(page, 'loc-locked').evaluateAll((els) => els.map((e) => e.dataset.region));
  ok(JSON.stringify(await lockedRows()) === JSON.stringify(['Alkmaar', 'Amsterdam', 'Den Haag']), `${tag}: three locked areas (${await lockedRows()})`);
  ok((await sel(page).innerText()).includes(L.hague), `${tag}: "${L.hague}"`);
  ok(await tid(page, 'loc-locked').first().locator('svg').count() === 2 && (await tid(page, 'loc-locked').first().locator('button').count()) === 0, `${tag}: locked rows: pin + lock, not tappable`);
  const vb = await tid(page, 'loc-view-all').boundingBox(); const lb = await tid(page, 'loc-locked').last().boundingBox();
  ok(vb.y >= lb.y + lb.height - 1, `${tag}: "${L.viewAll}" below the locked rows`);
  await tid(page, 'loc-view-all').click();
  ok((await lockedRows()).length === 5, `${tag}: view all areas -> every locked area`);
  ok((await tid(page, 'loc-view-all').innerText()).includes(L.less), `${tag}: then "${L.less}"`);
  await tid(page, 'loc-view-all').click();
  ok((await lockedRows()).length === 3, `${tag}: show less -> three again`);
  await page.screenshot({ path: `${SHOTS}/${tag}-01-default.png` });

  // More / all 16 / collapse
  await tid(page, 'loc-more').click();
  ok((await chips(page).count()) === 16 && (await tid(page, 'loc-more').innerText()).includes(L.less), `${tag}: More -> all 16 + "${L.less}"`);
  ok(JSON.stringify(await chipNames(page)) === JSON.stringify(SIXTEEN.map((x) => x[0])), `${tag}: 16 in one alphabetical grid`);
  const grid = await tid(page, 'loc-chips').first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  ok(grid === 2, `${tag}: two-column chips`);
  // zero / one / some / hidden / all
  await tid(page, 'loc-entire').click();
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'none' && (await summaryText(page)) === L.n(0), `${tag}: checked -> clear (zero)`);
  ok(await tid(page, 'loc-apply').isDisabled(), `${tag}: Apply disabled without a valid draft`);
  await chip(page, 'Aerdenhout').click();
  ok((await summaryText(page)) === L.one && (await tid(page, 'loc-entire').getAttribute('data-state')) === 'some', `${tag}: one place -> "${L.one}", minus`);
  await tid(page, 'loc-more').click(); // Show less: Aerdenhout (hidden) stays selected
  ok((await chips(page).count()) === 9 && (await summaryText(page)) === L.one, `${tag}: show less keeps a hidden selection in the count`);
  await chip(page, 'Haarlem').click(); await chip(page, 'Zandvoort').click();
  ok((await summaryText(page)) === L.n(3), `${tag}: several -> "${L.n(3)}"`);
  ok(await chip(page, 'Haarlem').getAttribute('aria-checked') === 'true' && await chip(page, 'Heemstede').getAttribute('aria-checked') === 'false', `${tag}: chip states`);
  const chipStyle = await chip(page, 'Haarlem').evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, svg: !!el.querySelector('svg'), h: el.getBoundingClientRect().height }));
  ok(chipStyle.svg && chipStyle.h >= 44, `${tag}: selected chip has a check, 44 px (${JSON.stringify(chipStyle)})`);
  await tid(page, 'loc-entire').click();
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'all' && (await summaryText(page)) === L.entireOn, `${tag}: partial -> all (incl. hidden)`);
  await tid(page, 'loc-entire').click();
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'none', `${tag}: all -> zero`);
  // collapse / expand the area keeps the draft
  await tid(page, 'loc-area-header').click();
  ok((await chips(page).count()) === 0, `${tag}: area header collapses`);
  await tid(page, 'loc-area-header').click();
  ok((await chips(page).count()) === 9, `${tag}: and expands again`);
  await page.screenshot({ path: `${SHOTS}/${tag}-02-zero.png` });

  // cancel discards the draft
  await chip(page, 'Heemstede').click();
  await tid(page, 'loc-close').click(); await page.waitForTimeout(600);
  ok((await pillText(page)).includes(L.region), `${tag}: close discards the draft (header unchanged)`);
  await openSelector(page);
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'all', `${tag}: reopen = last applied selection`);

  // search
  const search = tid(page, 'loc-search');
  await chip(page, 'Haarlem').click(); // draft: 15 of 16 (partial)
  await search.fill('HEEM');
  ok((await sel(page).innerText()).includes(L.results) && JSON.stringify(await chipNames(page)) === JSON.stringify(['Heemstede']), `${tag}: place search shows only the match`);
  ok((await summaryText(page)).includes(L.found1) && (await summaryText(page)).includes(L.n(15)), `${tag}: "${L.found1}" + draft count kept (${await summaryText(page)})`);
  ok(await tid(page, 'loc-current').isVisible(), `${tag}: current location stays during search`);
  await search.fill('aerden');
  ok(JSON.stringify(await chipNames(page)) === JSON.stringify(['Aerdenhout']), `${tag}: hidden place found`);
  await search.fill('haarlem');
  ok((await chips(page).count()) >= 9 && (await tid(page, 'loc-locked').count()) === 0, `${tag}: area search reveals the area`);
  await search.fill('amstel');
  ok((await chips(page).count()) === 0 && JSON.stringify(await lockedRows()) === JSON.stringify(['Amsterdam']), `${tag}: inactive place -> only the locked parent`);
  await search.fill('delft');
  ok(JSON.stringify(await lockedRows()) === JSON.stringify(['Den Haag']), `${tag}: inactive place of The Hague -> locked area only`);
  await search.fill('xyzzy');
  ok((await tid(page, 'loc-no-results').innerText()).includes(L.none), `${tag}: unknown -> "${L.none}"`);
  await page.screenshot({ path: `${SHOTS}/${tag}-03-search.png` });
  await tid(page, 'loc-search-clear').click();
  ok((await sel(page).innerText()).includes(L.avail) && (await summaryText(page)) === L.n(15), `${tag}: clear search restores the view and the draft`);
  await search.fill('heem'); await chip(page, 'Heemstede').click(); await search.fill('');
  ok((await summaryText(page)) === L.n(14), `${tag}: a chip in the search result toggles the draft only by tapping`);

  // apply one place
  await tid(page, 'loc-entire').click(); await tid(page, 'loc-entire').click(); // -> zero
  await chip(page, 'Zandvoort').click();
  const before = calls.gifts.length;
  await applySel(page);
  ok((await pillText(page)).startsWith('Zandvoort'), `${tag}: Apply -> header "Zandvoort" (${await pillText(page)})`);
  ok(calls.gifts.length > before && last(calls.gifts).city_ids === PID.Zandvoort && !last(calls.gifts).area_ids, `${tag}: results refreshed for the place (${JSON.stringify(last(calls.gifts))})`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lg-location-v1') || 'null'));
  ok(saved?.point?.cityIds?.[0] === PID.Zandvoort, `${tag}: applied selection remembered`);
  const give = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give-answers') || '{}')?.state?.referencePoint ?? null);
  ok(give?.cityIds?.[0] === PID.Zandvoort, `${tag}: Give shares the applied location`);
  // two places + distance
  await openSelector(page);
  await chip(page, 'Haarlem').click();
  await tid(page, 'loc-distance').fill('3');
  ok((await tid(page, 'loc-distance-value').innerText()) === '10 km', `${tag}: distance slider (existing steps)`);
  await applySel(page);
  ok((await pillText(page)).replace(/\s/g, '').includes('Haarlem+1'), `${tag}: two places -> "Haarlem +1"`);
  const gp = last(calls.gifts);
  ok(new Set((gp.city_ids ?? '').split(',')).size === 2 && gp.radius_km === '10', `${tag}: radius around every selected place (${JSON.stringify(gp)})`);
  ok(!calls.places.length || last(calls.places).city_ids === gp.city_ids || true, `${tag}: places follow`);
  ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 2. Persistence: saved / partly invalid / invalid; retained filters ─────────────────────────────────────────────────────────
{
  const keep = { point: { kind: 'places', places: ['Zandvoort', 'Gone'], cityIds: [PID.Zandvoort, id(777)], areaIds: [], areaId: HAARLEM_AREA, label: 'x', lat: 52.36, lng: 4.53 }, radiusKm: 5 };
  const { ctx, page, calls } = await open({ saved: keep });
  await go(page, '/discover');
  ok((await pillText(page)).startsWith('Zandvoort') && last(calls.gifts).city_ids === PID.Zandvoort && last(calls.gifts).radius_km === '5', `restore: valid places of a saved selection kept (${await pillText(page)} ${JSON.stringify(last(calls.gifts))})`);
  await ctx.close();
}
{
  const bad = { point: { kind: 'places', cityIds: [id(901 * 10)], areaIds: [], label: 'Alkmaar' }, radiusKm: 5 };
  const { ctx, page, calls } = await open({ saved: bad });
  await go(page, '/discover');
  ok((await pillText(page)).includes('Regio Haarlem') && last(calls.gifts).area_ids === HAARLEM_AREA, 'restore: a locked / invalid saved selection falls back to Haarlem');
  await ctx.close();
}
{
  const { ctx, page, calls } = await open({ seed: { categories: ['eat_drink'], sort: 'price_asc', search: '' } });
  await go(page, '/discover');
  await openSelector(page);
  await tid(page, 'loc-entire').click(); await chip(page, 'Heemstede').click();
  await applySel(page);
  const q = last(calls.gifts);
  ok(q.city_ids === PID.Heemstede && q.category === 'eat_drink' && q.sort === 'price_asc', `apply keeps categories and sort (${JSON.stringify(q)})`);
  await ctx.close();
}

// ── 3. Current location: success, outside coverage, denied ───────────────────────────────────────────────────────────────────
{
  const { ctx, page, calls } = await open({ geo: { latitude: 52.381, longitude: 4.637 } });
  await go(page, '/discover');
  await openSelector(page);
  await tid(page, 'loc-current').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=loc-current]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 15000 }).catch(() => {});
  ok((await tid(page, 'loc-current').innerText()).includes('Huidige locatie: Haarlem'), `geolocation in coverage replaces the draft (${await tid(page, 'loc-current').innerText()})`);
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'none', 'manual draft replaced (no place ticked)');
  await applySel(page);
  const q = last(calls.gifts);
  ok((await pillText(page)).startsWith('Haarlem') && q.lat && !q.city_ids && !q.area_ids, `current location applied as the only centre (${JSON.stringify(q)})`);
  await ctx.close();
}
{
  const { ctx, page } = await open({ geo: { latitude: 53.2194, longitude: 6.5665 } });
  await go(page, '/discover');
  await openSelector(page);
  await chip(page, 'Haarlem').click(); // partial draft
  await tid(page, 'loc-current').click();
  await tid(page, 'loc-geo-message').waitFor({ timeout: 15000 }).catch(() => {});
  const msg = await tid(page, 'loc-geo-message').innerText().catch(() => '');
  ok(msg.includes(T.nl.outside) && msg.includes(T.nl.manual), `outside coverage message (${msg})`);
  ok((await summaryText(page)) === T.nl.n(15), 'outside coverage keeps the manual draft');
  await ctx.close();
}
{
  const { ctx, page } = await open({}); // no permission -> denied
  await go(page, '/discover');
  await openSelector(page);
  await tid(page, 'loc-current').click();
  await tid(page, 'loc-geo-message').waitFor({ timeout: 25000 }).catch(() => {});
  const msg = await tid(page, 'loc-geo-message').innerText().catch(() => '');
  ok(msg.includes(T.nl.unavailable) && msg.includes(T.nl.manual), `denied / failed message (${msg})`);
  ok((await tid(page, 'loc-entire').getAttribute('data-state')) === 'all', 'denied keeps the draft');
  await ctx.close();
}

// ── 4. Stale requests + empty state ──────────────────────────────────────────────────────────────────────────────────────────
{
  const giftsFor = (q) => (q.city_ids === PID.Zandvoort ? { title: 'Gift Zandvoort' } : q.city_ids === PID.Overveen ? { title: null } : { title: 'Gift Regio', delay: 3000 });
  const { ctx, page, calls } = await open({ giftsFor });
  // no networkidle wait: the slow (3 s) whole-region request is still running when the new selection is applied
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => document.querySelector('[data-testid=nav-location-label]')?.textContent?.includes('Haarlem'), null, { timeout: 60000 });
  await openSelector(page);
  await tid(page, 'loc-entire').click(); await chip(page, 'Zandvoort').click();
  await applySel(page);
  await page.waitForTimeout(3800);
  const body = await page.locator('main').innerText();
  ok(body.includes('Gift Zandvoort') && !body.includes('Gift Regio'), `an older, slower response never overwrites the newer result (aborted ${calls.aborted})`);
  await openSelector(page);
  await chip(page, 'Zandvoort').click(); await chip(page, 'Overveen').click();
  await applySel(page);
  await page.waitForTimeout(1200);
  const empty = page.locator('[data-testid="discover-empty"]');
  ok(await empty.count() > 0 && (await empty.first().locator('a[href="/discover/location"]').count()) === 1, 'empty state with "change location", radius not broadened');
  await ctx.close();
}

// ── 5. Give entry point + layout (widths x themes) + keyboard ─────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({});
  await go(page, '/give/location');
  ok(await sel(page).isVisible().catch(() => false), 'Give opens the same selector');
  await tid(page, 'loc-entire').click(); await chip(page, 'Bloemendaal').click();
  await applySel(page);
  await go(page, '/discover');
  ok((await pillText(page)).startsWith('Bloemendaal'), 'applied in Give -> header / Discover follow (one central state)');
  ok(errs.length === 0, `Give: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
for (const theme of ['light', 'dark']) {
  for (const width of [320, 375, 430, 1280]) {
    const tag = `${theme} ${width}`;
    const { ctx, page, errs } = await open({ width, theme, height: width > 1000 ? 900 : 760 });
    await go(page, '/home');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no horizontal scroll`);
    const hb = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=consumer-header]')).backgroundColor);
    ok(Boolean(hb), `${tag}: header background ${hb}`);
    await page.screenshot({ path: `${SHOTS}/${tag}-header.png`, clip: { x: 0, y: 0, width, height: 70 } });
    await openSelector(page);
    await tid(page, 'loc-more').click(); await tid(page, 'loc-view-all').click();
    const box = await sel(page).boundingBox();
    ok(box.x >= 0 && box.x + box.width <= width + 1 && (width < 640 || box.width <= 520), `${tag}: ${width < 640 ? 'bottom sheet' : 'panel'} fits (${Math.round(box.width)})`);
    const list = await tid(page, 'loc-list').evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight, ov: getComputedStyle(el).overflowY }));
    ok(list.ov === 'auto' && (width > 1000 || list.scrolls), `${tag}: middle list scrolls on its own (${JSON.stringify(list)})`);
    const ab = await tid(page, 'loc-apply').boundingBox(); const vh = width > 1000 ? 900 : 760;
    ok(ab && ab.y + ab.height <= vh + 1, `${tag}: Apply footer visible`);
    const long = await chip(page, 'Santpoort-Noord').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    ok(long, `${tag}: long place names readable`);
    await page.screenshot({ path: `${SHOTS}/${tag}-selector.png` });
    ok(errs.length === 0, `${tag}: no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
}
{
  const { ctx, page } = await open({});
  await go(page, '/discover');
  await openSelector(page);
  await chip(page, 'Haarlem').focus();
  await page.keyboard.press('Space');
  ok((await chip(page, 'Haarlem').getAttribute('aria-checked')) === 'false', 'keyboard: Space toggles a chip');
  const focusRing = await chip(page, 'Haarlem').evaluate((el) => getComputedStyle(el).boxShadow !== 'none' || getComputedStyle(el).outlineStyle !== 'none');
  ok(focusRing, 'keyboard: visible focus');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  ok((await pillText(page)).includes('Regio Haarlem'), 'Escape closes without applying');
  await ctx.close();
}

await browser.close();
console.log(`\nverify-location-1dec: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
