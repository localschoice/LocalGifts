/**
 * A4 Store Page, real browser against production builds, every API mocked: the mock answers on the build's dead API address and any request
 * to another host is aborted, so nothing reaches a backend or database. Fictional sample photos are served only by this mock.
 *
 * Run: build local-gifts and admin with NEXT_PUBLIC_API_URL=http://127.0.0.1:39999 and NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:39998,
 * `next start -p 3111` (local-gifts) and `next start -p 3112` (admin), then
 *   A4_SHOTS=<dir> A4_ASSETS=<pack>/01_WORKSTREAMS/_SHARED_VISUAL_ASSETS/assets node scripts/verify-a4-store-page.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const APP = process.env.A4_APP ?? 'http://127.0.0.1:3111';
const ADMIN = process.env.A4_ADMIN ?? 'http://127.0.0.1:3112';
const SHOTS = process.env.A4_SHOTS ?? '/tmp/a4-shots';
const ASSETS = process.env.A4_ASSETS;
fs.mkdirSync(SHOTS, { recursive: true });

const LOC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 860 };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const img = (n) => `http://img.test/${n}`;
const GALLERY = [
  ['a4_gallery_unique_01.jpg', 'Gerechten'], ['a4_gallery_unique_02.jpg', 'Gerechten'], ['a4_gallery_unique_03.jpg', 'Gerechten'], ['a4_gallery_unique_04.jpg', 'Gerechten'],
  ['a4_gallery_unique_05.jpg', 'Interieur'], ['a4_gallery_unique_06.jpg', 'Interieur'], ['a4_gallery_unique_07.jpg', 'Terras'], ['a4_gallery_unique_08.jpg', 'Terras'],
].map(([file, category], i) => ({ url: img(file), category, alt: `${category} ${i + 1}` }));
const MENU_PHOTOS = [
  { id: 'm1', url: img('a4_menu_photo_01.jpg'), alt: 'Ontbijtkaart', category: 'Ontbijt' }, { id: 'm2', url: img('a4_menu_photo_02.jpg'), alt: 'Lunchkaart', category: 'Lunch' }, { id: 'm3', url: img('a4_menu_photo_03.jpg'), alt: 'Drankenkaart', category: 'Dranken' },
];
const CONTENT = { categories: [
  { id: 'c1', name: 'Ontbijt', items: [{ id: 'i1', name: 'Croissant & boter', description: 'Vers uit de oven', price_cents: 450 }, { id: 'i2', name: 'Yoghurt & granola', price_cents: 850 }] },
  { id: 'c2', name: 'Lunch', items: [{ id: 'i3', name: 'Lunchplank voor twee', description: 'Om samen te delen', price_cents: 2950 }] },
] };
const publicPhotoMenu = { categories: MENU_PHOTOS.map((p) => ({ name: p.category, photos: [{ id: p.id, url: p.url, alt: p.alt }] })), total: 3 };
const publicList = { revision_id: 'r1', published_at: '2026-11-01T10:00:00Z', categories: CONTENT.categories };
const weekly = { monday: [], tuesday: [{ open: '10:00', close: '17:00' }], wednesday: [{ open: '12:00', close: '15:00' }, { open: '17:00', close: '22:00' }], thursday: [{ open: '10:00', close: '21:00' }], friday: [{ open: '10:00', close: '22:00' }], saturday: [{ open: '09:00', close: '22:00' }], sunday: [{ open: '11:00', close: '16:00' }] };
const PLACE = {
  id: LOC, slug: 'bistro-noor', name: 'Bistro Noor', category: 'Eat & Drink', description_nl: 'Goed eten brengt mensen samen.', description_en: 'Good food brings people together.', address: 'Zeestraat 12, Zandvoort',
  images: GALLERY.map((g) => g.url), gallery: GALLERY, website: null, coordinates: { lat: 52.37, lng: 4.53 }, contact: {}, opening_hours: { tuesday: '10:00-17:00' }, weekly_hours: weekly, timezone: 'Europe/Amsterdam',
  special_dates: [{ id: 'e1', date: '2026-12-25', end_date: null, closed: true, note: 'Eerste kerstdag' }, { id: 'e2', date: '2026-12-27', end_date: '2026-12-30', closed: true, note: 'Tijdelijk gesloten' }, { id: 'e3', date: '2026-12-24', end_date: null, closed: false, periods: [{ open: '10:00', close: '16:00' }], note: 'Kerstavond' }],
  city: { name: 'Zandvoort' }, gifts: [], reviews: [], rating_average: null, rating_count: 0, attributes: [], features: [], suitable_for: [],
};
const MENUS = {
  both: { formats: ['photos', 'list'], photo_menu: publicPhotoMenu, structured_menu: publicList, items: [], categories: [] },
  photos: { formats: ['photos'], photo_menu: publicPhotoMenu, structured_menu: null, items: [], categories: [] },
  list: { formats: ['list'], photo_menu: null, structured_menu: publicList, items: [], categories: [] },
  none: { formats: [], photo_menu: null, structured_menu: null, items: [], categories: [] },
};
const SESSION_BODY = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, onboarding_readiness: null, locked_fields: { location: [], gift: [] } };
const merchantState = () => ({
  hours: { weekly_hours: structuredClone(weekly), timezone: 'Europe/Amsterdam' },
  exceptions: structuredClone(PLACE.special_dates.map((e) => ({ open_time: null, close_time: null, ...e }))),
  gallery: structuredClone(GALLERY),
  menuPhotos: structuredClone(MENU_PHOTOS),
  menu: { business_live: true, photo_count: 3, draft: null, in_review: null, changes_required: null, approved_waiting: null, published: { id: 'r1', revision_number: 1, status: 'PUBLISHED', content: CONTENT, counts: { categories: 2, items: 3 } }, history: [] },
  writes: [],
});

let pass = 0; let fail = 0;
const ok = (id, cond, detail = '') => { if (cond) pass += 1; else fail += 1; console.log(`${cond ? 'PASS' : 'FAIL'} [${id}] ${detail}`); };

const browser = await chromium.launch();

async function open({ locale = 'nl', viewport = MOBILE, signedIn = false, menu = 'both', state = merchantState(), place = PLACE, admin = null }) {
  const ctx = await browser.newContext({ viewport });
  const leaks = [];
  await ctx.addInitScript(({ s, signedIn, locale, admin }) => {
    if (signedIn) localStorage.setItem('sb-127-auth-token', JSON.stringify(s));
    localStorage.setItem('lg_locale', locale);
    localStorage.setItem('lg_business_locale', locale);
    if (admin) { localStorage.setItem('admin_token', 'test-token'); localStorage.setItem('lg_admin_locale', locale); }
  }, { s: SESSION, signedIn, locale, admin: !!admin });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const origin = req.headers().origin ?? '*';
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') return ASSETS ? route.fulfill({ path: path.join(ASSETS, path.basename(url.pathname)) }) : route.abort();
    if (url.port === '39998') return req.method() === 'OPTIONS' ? json({}) : json(url.pathname.endsWith('/user') ? USER : {});
    if (url.port === '39999') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      const body = (() => { try { return req.postDataJSON(); } catch { return null; } })();
      if (req.method() !== 'GET') state.writes.push({ method: req.method(), path: p, body });
      if (admin) return admin(p, req.method(), body, json);
      if (p === `/api/lg/locations/${LOC}`) return json(place);
      if (p === `/api/lg/locations/${LOC}/menu`) return json(MENUS[menu]);
      if (p === '/api/business/me') return json({ ...SESSION_BODY, locale });
      if (p === '/api/business/locations') return json([{ id: LOC, name: 'Bistro Noor', active: true }]);
      const base = `/api/business/locations/${LOC}`;
      if (p === `${base}/hours`) { if (req.method() === 'PUT') { state.hours = { weekly_hours: body.weekly_hours, timezone: body.timezone }; } return json(state.hours); }
      if (p === `${base}/special-dates`) {
        if (req.method() === 'POST') {
          const range = !!body.end_date;
          const hit = state.exceptions.find((e) => (!!e.end_date === range) && (range ? body.date <= e.end_date && e.date <= body.end_date : e.date === body.date));
          if (hit) return json({ error: 'exception_overlap', message: 'overlap', conflict: hit }, 409);
          const row = { id: `e${Date.now()}`, ...body }; state.exceptions.push(row); return json(row, 201);
        }
        return json(state.exceptions);
      }
      if (p.startsWith(`${base}/special-dates/`)) {
        const id = p.split('/').pop();
        if (req.method() === 'DELETE') { state.exceptions = state.exceptions.filter((e) => e.id !== id); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': origin } }); }
        const row = state.exceptions.find((e) => e.id === id); Object.assign(row, body); return json(row);
      }
      if (p === `${base}/gallery`) {
        if (req.method() === 'POST') { state.gallery.push({ url: img('a4_gallery_unique_08.jpg?n=' + state.gallery.length), category: '', alt: '' }); }
        if (req.method() === 'PATCH') Object.assign(state.gallery.find((g) => g.url === body.url), body);
        if (req.method() === 'DELETE') state.gallery = state.gallery.filter((g) => g.url !== body.url);
        return json({ photos: state.gallery });
      }
      if (p === `${base}/gallery/order`) { state.gallery = body.urls.map((u) => state.gallery.find((g) => g.url === u)); return json({ photos: state.gallery }); }
      if (p === `${base}/gallery/replace`) return json({ photos: state.gallery });
      if (p === `${base}/menu-photos`) { if (req.method() === 'POST') return json({ error: 'image_invalid_type', message: 'bad' }, 400); return json({ photos: state.menuPhotos }); }
      if (p === `${base}/menu-photos/order`) { state.menuPhotos = body.ids.map((id) => state.menuPhotos.find((m) => m.id === id)); return json({ photos: state.menuPhotos }); }
      if (p.startsWith(`${base}/menu-photos/`)) {
        const id = p.split('/').pop();
        if (req.method() === 'DELETE') state.menuPhotos = state.menuPhotos.filter((m) => m.id !== id);
        return json({ photos: state.menuPhotos });
      }
      if (p === `${base}/structured-menu`) return json(state.menu);
      if (p === `${base}/structured-menu/draft`) {
        state.menu.draft ??= { id: 'r2', revision_number: 2, status: 'DRAFT', updated_at: '2026-11-05T10:00:00Z', content: structuredClone(state.menu.published?.content ?? { categories: [] }), counts: { categories: 2, items: 3 } };
        return json(state.menu.draft);
      }
      if (p.endsWith('/submit')) {
        if (!body?.confirmed) return json({ error: 'confirmation_required' }, 422);
        state.menu.in_review = { ...state.menu.draft, status: 'IN_REVIEW' }; state.menu.draft = null; return json(state.menu.in_review);
      }
      if (p.includes('/structured-menu/revisions/')) {
        state.menu.draft = { ...state.menu.draft, content: body.content, updated_at: new Date().toISOString() }; return json(state.menu.draft);
      }
      return json({ data: [], rows: [], items: [], count: 0, total: 0 });
    }
    if (url.hostname !== '127.0.0.1') { leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, state, errors, leaks };
}

const shot = async (page, name, fullPage = true) => { await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); };
const combos = [['nl', MOBILE, 'mobile'], ['en', MOBILE, 'mobile'], ['nl', DESKTOP, 'desktop'], ['en', DESKTOP, 'desktop']];
const place = (tab = '') => `${APP}/place/${LOC}${tab}`;

// ── Public gallery ───────────────────────────────────────────
for (const [locale, viewport, device] of combos) {
  const { ctx, page, errors } = await open({ locale, viewport });
  await page.goto(place(), { waitUntil: 'load' });
  const allLabel = locale === 'nl' ? 'Bekijk alle foto’s' : 'View all photos';
  const viewAll = page.getByTestId('view-all-photos');
  await viewAll.waitFor();
  ok('A4-03', (await viewAll.innerText()).includes(allLabel), `${locale} ${device} hero button "${allLabel}"`);
  ok('A4-26', (await page.locator('[role=tab]').count()) === 4, `${locale} ${device} still four tabs`);
  await shot(page, `24_store_overview_${locale}_${device}`);
  await viewAll.click();
  const dialog = page.getByTestId('gallery-dialog');
  await dialog.waitFor();
  ok('A4-03', (await page.getByTestId('gallery-thumb').count()) === 8, `${locale} ${device} all 8 photos`);
  await dialog.getByRole('button', { name: /Terras/ }).click();
  ok('A4-03', (await page.getByTestId('gallery-thumb').count()) === 2, `${locale} ${device} category filter`);
  await shot(page, `13_gallery_filter_${locale}_${device}`, false);
  await dialog.getByRole('button', { name: new RegExp(locale === 'nl' ? 'Alle foto' : 'All photos') }).click();
  await shot(page, `13_gallery_${locale}_${device}`, false);
  if (locale === 'nl' && device === 'mobile') {
    await page.getByTestId('gallery-thumb').first().click();
    const lightbox = page.getByTestId('gallery-lightbox');
    await lightbox.waitFor();
    await page.keyboard.press('ArrowRight');
    ok('A4-28', (await lightbox.innerText()).includes('Foto 2 van 8'), 'arrow key moves to next photo');
    ok('A4-28', (await lightbox.getByRole('button', { name: 'Volgende foto' }).count()) === 1 && (await lightbox.getByRole('button', { name: 'Vorige foto' }).count()) === 1, 'labelled next/previous buttons');
    ok('A4-28', (await lightbox.locator('img').getAttribute('alt')) === 'Gerechten 2', 'alt text from the business');
    await page.keyboard.press('Escape');
    ok('A4-28', (await lightbox.count()) === 0 && (await dialog.count()) === 1, 'Esc closes the photo first');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    ok('A4-28', (await dialog.count()) === 0, 'Esc closes the gallery');
    ok('A4-28', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'view-all-photos'), 'focus returns to the opener');
    await viewAll.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    ok('A4-28', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Sluiten'), 'keyboard opens it, focus inside, close labelled');
    await page.keyboard.press('Shift+Tab');
    ok('A4-28', await page.evaluate(() => !!document.activeElement?.closest('[data-testid=gallery-dialog]')), 'focus stays in the dialog');
  }
  ok('A4-15', errors.length === 0, `${locale} ${device} no page errors ${errors.join('; ')}`);
  await ctx.close();
}

{
  const { ctx, page } = await open({ place: { ...PLACE, images: [], gallery: [] } });
  await page.goto(place(), { waitUntil: 'load' });
  await page.locator('[role=tab]').first().waitFor();
  ok('A4-15', (await page.getByTestId('view-all-photos').count()) === 0, 'no gallery link when there are no photos (no dead link)');
  ok('A4-20', (await page.locator('img[alt^="Bistro Noor"]').count()) === 0, 'placeholder instead of a broken hero');
  await shot(page, 'empty_gallery_hero_nl_mobile', false);
  await ctx.close();
}

// ── Public hours ─────────────────────────────────────────────
for (const [locale, viewport, device] of combos) {
  const { ctx, page } = await open({ locale, viewport });
  await page.goto(place(), { waitUntil: 'load' });
  const special = page.getByTestId('public-special-hours');
  await special.waitFor();
  const closed = locale === 'nl' ? 'Gesloten' : 'Closed';
  ok('A4-16', (await page.getByTestId('public-hours-wednesday').innerText()).includes('12:00–15:00, 17:00–22:00'), `${locale} ${device} split hours on the page`);
  ok('A4-16', (await page.getByTestId('public-hours-monday').innerText()).includes(closed), `${locale} ${device} closed day shown`);
  ok('A4-16', (await special.innerText()).includes('Kerstavond') && (await special.innerText()).includes('10:00–16:00'), `${locale} ${device} exceptions next to weekly hours`);
  await special.scrollIntoViewIfNeeded();
  await shot(page, `12_public_hours_${locale}_${device}`, false);
  await ctx.close();
}

// ── Public Menu & Prices ─────────────────────────────────────
for (const [locale, viewport, device] of combos) {
  const nl = locale === 'nl';
  {
    const { ctx, page } = await open({ locale, viewport, menu: 'both' });
    await page.goto(place('?tab=menu'), { waitUntil: 'load' });
    const selector = page.getByTestId('menu-format-selector');
    await selector.waitFor();
    ok('A4-10', (await selector.getByRole('button').allInnerTexts()).join('|') === (nl ? 'Menufoto’s|Menulijst' : 'Menu photos|Menu list'), `${locale} ${device} both selectors`);
    await page.getByTestId('menu-photo-view').waitFor();
    await shot(page, `14_photo_menu_${locale}_${device}`);
    await selector.getByRole('button', { name: nl ? 'Menulijst' : 'Menu list' }).click();
    const list = page.getByTestId('menu-list-view');
    await list.waitFor();
    ok('A4-13', (await list.innerText()).includes('€ 29,50') && (await list.innerText()).includes('Lunchplank voor twee'), `${locale} ${device} real price, merchant text untranslated`);
    await shot(page, `20_menu_list_${locale}_${device}`);
    if (nl && device === 'mobile') {
      await selector.getByRole('button', { name: 'Menufoto’s' }).focus();
      await page.keyboard.press('Enter');
      await page.getByTestId('menu-photo-view').waitFor();
      ok('A4-28', true, 'menu selector works from the keyboard');
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ locale, viewport, menu: 'photos' });
    await page.goto(place('?tab=menu'), { waitUntil: 'load' });
    await page.getByTestId('menu-photo-view').waitFor();
    ok('A4-05', (await page.getByTestId('menu-format-selector').count()) === 0, `${locale} ${device} no selector with photos only`);
    ok('A4-24', !(await page.locator('#place-tabpanel').innerText()).includes(nl ? 'Menulijst\n' : 'Menu list\n'), `${locale} ${device} no Menu list option`);
    ok('A4-05', (await page.getByTestId('menu-photo-only-note').innerText()).length > 10, `${locale} ${device} photo-only note`);
    await shot(page, `14_photo_only_${locale}_${device}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ locale, viewport, menu: 'list' });
    await page.goto(place('?tab=menu'), { waitUntil: 'load' });
    await page.getByTestId('menu-list-view').waitFor();
    ok('A4-05', (await page.getByTestId('menu-format-selector').count()) === 0 && (await page.getByTestId('menu-photo-view').count()) === 0, `${locale} ${device} list only, no broken photo selector`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ locale, viewport, menu: 'none' });
    await page.goto(place('?tab=menu'), { waitUntil: 'load' });
    const empty = page.getByTestId('menu-empty');
    await empty.waitFor();
    ok('A4-23', (await empty.innerText()).length > 5 && (await page.locator('#place-tabpanel').getByRole('link').count()) === 0, `${locale} ${device} one empty state, no upload control for visitors`);
    await shot(page, `25_public_empty_${locale}_${device}`);
    await ctx.close();
  }
}

// ── Merchant ─────────────────────────────────────────────────
for (const [locale, viewport, device] of combos) {
  const nl = locale === 'nl';
  const session = await open({ locale, viewport, signedIn: true });
  const { ctx, page, state, errors } = session;

  await page.goto(`${APP}/business/more/hours`, { waitUntil: 'load' });
  await page.getByTestId('hours-monday').waitFor();
  ok('A4-01', (await page.getByTestId('hours-monday').innerText()).includes(nl ? 'Gesloten' : 'Closed'), `${locale} ${device} Closed day`);
  await shot(page, `12_hours_${locale}_${device}`);
  const friday = page.getByTestId('hours-friday');
  await friday.getByText(nl ? 'Tijdvak toevoegen' : 'Add time period').click();
  await friday.locator('input[type=time]').nth(2).fill('21:00');
  ok('A4-02', (await friday.getByRole('alert').innerText()).length > 5, `${locale} ${device} overlap message in the UI`);
  ok('A4-02', await page.getByRole('button', { name: nl ? 'Openingstijden opslaan' : 'Save opening hours' }).isDisabled(), `${locale} ${device} save blocked`);
  await friday.locator('input[type=time]').nth(2).fill('22:30');
  await friday.locator('input[type=time]').nth(3).fill('23:00');
  await page.getByRole('button', { name: nl ? 'Openingstijden opslaan' : 'Save opening hours' }).click();
  await page.getByText(nl ? 'Opgeslagen' : 'Saved').waitFor();
  ok('A4-01', state.hours.weekly_hours.friday.length === 2 && state.hours.weekly_hours.monday.length === 0, `${locale} ${device} saved split friday, monday still closed`);

  await page.goto(`${APP}/business/more/hours/exceptions`, { waitUntil: 'load' });
  await page.getByTestId('exception-row').first().waitFor();
  await shot(page, `22_exceptions_${locale}_${device}`);
  await page.getByRole('button', { name: nl ? 'Uitzondering toevoegen' : 'Add exception' }).click();
  const form = page.getByTestId('exception-form');
  await form.locator('input[type=date]').first().fill('2026-12-25');
  await form.getByRole('button', { name: nl ? 'Uitzondering opslaan' : 'Save exception' }).click();
  const overlap = await form.getByRole('alert').innerText();
  ok('A4-17', overlap.includes(nl ? 'overlapt een bestaande uitzondering' : 'overlaps an existing exception'), `${locale} ${device} duplicate date blocked in UI, CSV copy`);
  await shot(page, `22_exception_overlap_${locale}_${device}`);
  await form.getByRole('button', { name: nl ? 'Datumbereik' : 'Date range' }).click();
  await form.locator('input[type=date]').nth(0).fill('2026-12-29');
  await form.locator('input[type=date]').nth(1).fill('2027-01-02');
  await form.getByRole('button', { name: nl ? 'Uitzondering opslaan' : 'Save exception' }).click();
  ok('A4-17', (await form.getByRole('alert').innerText()).includes('2026'), `${locale} ${device} overlapping range blocked, existing record named`);
  await form.locator('input[type=date]').nth(0).fill('2027-02-01');
  await form.locator('input[type=date]').nth(1).fill('2027-02-03');
  await form.getByRole('button', { name: nl ? 'Aangepaste tijden' : 'Adjusted hours' }).click();
  await form.getByRole('button', { name: nl ? 'Uitzondering opslaan' : 'Save exception' }).click();
  await page.getByTestId('exception-row').nth(3).waitFor();
  ok('A4-16', state.exceptions.some((e) => e.date === '2027-02-01' && e.end_date === '2027-02-03' && e.closed === false), `${locale} ${device} range with adjusted hours saved`);
  const lastRow = page.getByTestId('exception-row').last();
  await lastRow.getByRole('button', { name: nl ? 'Uitzondering verwijderen' : 'Remove exception' }).click();
  await lastRow.getByRole('alertdialog').getByRole('button', { name: nl ? 'Uitzondering verwijderen' : 'Remove exception' }).click();
  await page.waitForTimeout(400);
  ok('A4-16', !state.exceptions.some((e) => e.date === '2027-02-01'), `${locale} ${device} delete after confirmation`);

  await page.goto(`${APP}/business/more/gallery`, { waitUntil: 'load' });
  const manager = page.getByTestId('gallery-manager');
  await manager.waitFor();
  ok('A4-19', (await manager.locator('li').count()) === 8, `${locale} ${device} eight photos`);
  await shot(page, `23_gallery_manage_${locale}_${device}`);
  const secondUrl = state.gallery[1].url;
  await manager.locator('li').nth(1).getByRole('button', { name: nl ? 'Omhoog' : 'Move up' }).click();
  await page.waitForTimeout(350);
  ok('A4-19', state.gallery[0].url === secondUrl, `${locale} ${device} accessible reorder`);
  const beforeDrag = state.gallery[2].url;
  await manager.locator('li').nth(2).dragTo(manager.locator('li').nth(1));
  await page.waitForTimeout(350);
  ok('A4-19', state.gallery[1].url === beforeDrag, `${locale} ${device} drag and drop reorder`);
  await manager.locator('li').nth(0).getByRole('button', { name: nl ? 'Foto verwijderen' : 'Remove photo' }).click();
  await manager.locator('li').nth(0).getByRole('alertdialog').getByRole('button', { name: nl ? 'Foto verwijderen' : 'Remove photo' }).click();
  await page.waitForTimeout(350);
  ok('A4-20', !state.gallery.some((g) => g.url === secondUrl) && (await manager.locator('li').first().innerText()).includes(nl ? 'Hoofdfoto' : 'Main image'), `${locale} ${device} next photo becomes main`);

  await page.goto(`${APP}/business/menu`, { waitUntil: 'load' });
  await page.getByTestId('hub-photos').waitFor();
  await shot(page, `hub_menu_${locale}_${device}`);

  await page.goto(`${APP}/business/menu/photos`, { waitUntil: 'load' });
  const photos = page.getByTestId('menu-photo-manager');
  await photos.waitFor();
  await shot(page, `26_menu_photos_manage_${locale}_${device}`);
  await page.getByTestId('menu-photo-manager-input').setInputFiles({ name: 'evil.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
  ok('A4-15', (await photos.getByRole('alert').first().innerText()).includes('evil.png'), `${locale} ${device} upload error shown`);

  await page.goto(`${APP}/business/menu/structured`, { waitUntil: 'load' });
  await page.getByRole('button', { name: nl ? 'Nieuwe versie maken' : 'Create new version' }).click();
  await page.getByTestId('menu-item-row').first().waitFor();
  await page.getByRole('button', { name: nl ? 'Gerecht/dienst toevoegen' : 'Add item' }).click();
  const itemForm = page.getByTestId('menu-item-form');
  await itemForm.getByRole('button', { name: nl ? 'Wijzigingen opslaan' : 'Save changes' }).click();
  ok('A4-06', (await itemForm.getByRole('alert').count()) === 2, `${locale} ${device} name and price required`);
  await itemForm.locator('input').nth(0).fill('Tosti kaas');
  await itemForm.locator('input').nth(1).fill('12,345');
  await itemForm.getByRole('button', { name: nl ? 'Wijzigingen opslaan' : 'Save changes' }).click();
  ok('A4-06', (await itemForm.getByRole('alert').count()) === 1, `${locale} ${device} invalid price refused`);
  await itemForm.locator('input').nth(1).fill('7,50');
  await itemForm.getByRole('button', { name: nl ? 'Wijzigingen opslaan' : 'Save changes' }).click();
  await shot(page, `15_structured_draft_${locale}_${device}`);
  await page.getByRole('button', { name: nl ? 'Concept opslaan' : 'Save draft' }).click();
  await page.getByText(nl ? 'Opgeslagen' : 'Saved').waitFor();
  const saved = state.menu.draft.content.categories[0].items.at(-1);
  ok('A4-06', saved.price_cents === 750 && saved.name === 'Tosti kaas', `${locale} ${device} stored as cents, name as typed`);

  await page.getByRole('button', { name: nl ? 'Vraag menureview aan' : 'Request menu review' }).click();
  await page.waitForURL('**/structured/review');
  const submit = page.getByRole('button', { name: nl ? 'Vraag menureview aan' : 'Request menu review' });
  await submit.waitFor();
  ok('A4-07', await submit.isDisabled(), `${locale} ${device} needs the confirmation`);
  await shot(page, `16_request_review_${locale}_${device}`);
  await page.getByRole('checkbox').check();
  await submit.click();
  await page.waitForURL('**/menu/structured');
  await page.getByText(nl ? 'In beoordeling' : 'In Review').first().waitFor();
  await shot(page, `in_review_merchant_${locale}_${device}`);
  ok('A4-07', state.writes.some((w) => w.path.endsWith('/submit') && w.body?.confirmed === true), `${locale} ${device} submitted with confirmation`);
  ok('A4-13', errors.length === 0, `${locale} ${device} merchant no page errors ${errors.join('; ')}`);
  await ctx.close();

  const changed = merchantState();
  changed.menu.published = changed.menu.published;
  changed.menu.changes_required = { id: 'r2', revision_number: 2, status: 'CHANGES_REQUIRED', feedback: 'Controleer de prijzen in de categorie Lunch.', content: CONTENT, counts: { categories: 2, items: 3 } };
  const second = await open({ locale, viewport, signedIn: true, state: changed });
  await second.page.goto(`${APP}/business/menu/structured`, { waitUntil: 'load' });
  await second.page.getByTestId('menu-feedback').waitFor();
  ok('A4-08', (await second.page.getByTestId('menu-feedback').innerText()).includes(nl ? 'Wijzigingen nodig' : 'Changes Required'), `${locale} ${device} feedback and status shown`);
  await shot(second.page, `21_changes_merchant_${locale}_${device}`);
  await second.ctx.close();

  const empty = merchantState();
  empty.menu = { business_live: true, photo_count: 0, draft: null, in_review: null, changes_required: null, approved_waiting: null, published: null, history: [] };
  const third = await open({ locale, viewport, signedIn: true, state: empty });
  await third.page.goto(`${APP}/business/menu`, { waitUntil: 'load' });
  await third.page.getByTestId('hub-photos-empty').waitFor();
  ok('A4-23', (await third.page.getByRole('link', { name: nl ? 'Menufoto toevoegen' : 'Add menu photo' }).count()) === 1, `${locale} ${device} owner upload CTA`);
  await shot(third.page, `25_merchant_empty_${locale}_${device}`);
  await third.ctx.close();
}

// ── Admin ────────────────────────────────────────────────────
function adminMock({ live, status = 'IN_REVIEW', log }) {
  const revision = { id: 'r2', location_id: LOC, revision_number: 2, status, content: CONTENT, content_hash: 'hash-2', submitted_at: '2026-11-04T15:30:00Z', feedback: status === 'CHANGES_REQUIRED' ? 'Controleer de prijzen in de categorie Lunch.' : null, counts: { categories: 2, items: 3 } };
  const location = { id: LOC, name: 'Bistro Noor', category: 'Eat & Drink', city: 'Zandvoort', business_live: live, onboarding_status: live ? 'live' : 'paid_awaiting_activation' };
  const published = live ? { id: 'r1', revision_number: 1, status: 'PUBLISHED', content: { categories: [{ id: 'c2', name: 'Lunch', items: [{ id: 'i3', name: 'Lunchplank voor twee', price_cents: 2500 }, { id: 'old', name: 'Oud gerecht', price_cents: 700 }] }] } } : null;
  return (p, method, body, json) => {
    if (p === '/api/admin/me') return json({ id: 'a1', email: 'admin@test.local', role: 'admin', scope: 'all' });
    if (p === '/api/admin/menu-reviews') return json({ total: 1, data: [{ id: 'r2', revision_number: 2, status: revision.status, submitted_at: revision.submitted_at, counts: revision.counts, location }] });
    if (p === '/api/admin/menu-reviews/r2') return json({ revision, location, published, photo_count: 3, events: [{ id: 'ev', action: 'submitted', created_at: revision.submitted_at }] });
    if (p === '/api/admin/menu-reviews/r2/approve') { log.push(body); revision.status = live ? 'PUBLISHED' : 'APPROVED'; return json({ revision_id: 'r2', status: revision.status, business_live: live }); }
    if (p === '/api/admin/menu-reviews/r2/request-changes') { log.push(body); revision.status = 'CHANGES_REQUIRED'; revision.feedback = body.feedback; return json({ revision_id: 'r2', status: revision.status, business_live: live }); }
    return json({ data: [], rows: [], count: 0, total: 0 });
  };
}

async function setAdminLocale(page, locale) {
  await page.evaluate((l) => { for (const k of Object.keys(localStorage)) if (/lang|locale/i.test(k)) localStorage.setItem(k, l); }, locale);
}

for (const [locale, viewport, device] of combos) {
  const nl = locale === 'nl';
  for (const live of [false, true]) {
    const log = [];
    const { ctx, page, errors } = await open({ locale, viewport, admin: adminMock({ live, log }) });
    await page.goto(`${ADMIN}/lg-admin/menu-reviews/r2`, { waitUntil: 'load' });
    await page.getByTestId('review-approve').waitFor();
    await page.waitForTimeout(500);
    const approveLabel = (await page.getByTestId('review-approve').innerText()).trim();
    ok('A4-27', approveLabel === (nl ? 'Goedkeuren' : 'Approve'), `${locale} ${device} live=${live} button "${approveLabel}"`);
    const statusLabel = await page.getByTestId('business-status').innerText();
    ok('A4-27', statusLabel === (live ? 'LIVE' : (nl ? 'Nog niet LIVE' : 'Not LIVE yet')), `${locale} ${device} business status "${statusLabel}"`);
    ok('A4-09', (await page.getByTestId('approval-note').count()) === (live ? 0 : 1), `${locale} ${device} live=${live} approval note`);
    if (nl) {
      const body = await page.locator('main, body').first().innerText();
      const english = ['Approve', 'Request changes', 'In review', 'Business status', 'Changes required', 'Not LIVE', ' items', 'Structured menu'].filter((w) => body.includes(w));
      ok('A4-27', english.length === 0, `NL ${device} live=${live} no English review copy ${english}`);
    }
    await shot(page, `17_admin_review_${live ? 'live' : 'nonlive'}_${locale}_${device}`);
    await page.getByTestId('review-request-changes').click();
    ok('A4-08', (await page.getByRole('alert').count()) >= 1 && log.length === 0, `${locale} ${device} empty feedback blocked in UI`);
    await page.getByTestId('review-approve').click();
    const outcome = await page.getByTestId('review-outcome').innerText();
    const expected = live ? (nl ? 'Goedgekeurd en gepubliceerd' : 'Approved and published') : (nl ? 'Goedgekeurd — pas zichtbaar zodra de zaak LIVE is' : 'Approved — visible only once the business is LIVE');
    ok('A4-09', outcome.trim() === expected, `${locale} ${device} outcome "${outcome.trim()}"`);
    ok('A4-30', log[0]?.expected_content_hash === 'hash-2', `${locale} ${device} decision bound to the revision hash`);
    ok('A4-13', errors.length === 0, `${locale} ${device} admin no page errors ${errors.join('; ')}`);
    await ctx.close();
  }
  const log = [];
  const changed = await open({ locale, viewport, admin: adminMock({ live: true, status: 'CHANGES_REQUIRED', log }) });
  await changed.page.goto(`${ADMIN}/lg-admin/menu-reviews/r2`, { waitUntil: 'load' });
  await changed.page.getByTestId('review-feedback-on-file').waitFor();
  await changed.page.waitForTimeout(500);
  await shot(changed.page, `21_admin_changes_${locale}_${device}`);
  if (nl) ok('A4-27', (await changed.page.locator('body').innerText()).includes('Wijzigingen nodig') && !(await changed.page.locator('body').innerText()).includes('Corrections required'), `NL ${device} status "Wijzigingen nodig"`);
  await changed.ctx.close();

  const queue = await open({ locale, viewport, admin: adminMock({ live: false, log: [] }) });
  await queue.page.goto(`${ADMIN}/lg-admin/menu-reviews`, { waitUntil: 'load' });
  await queue.page.getByText('Bistro Noor').first().waitFor();
  await queue.page.waitForTimeout(500);
  await shot(queue.page, `admin_queue_${locale}_${device}`);
  if (device === 'desktop') ok('A4-27', (await queue.page.getByRole('link', { name: nl ? 'Menubeoordelingen' : 'Menu reviews' }).count()) >= 1, `${locale} nav entry`);
  await queue.ctx.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
