// #8 (client brief 1 Dec 2026, "Save Gift: Occasion Selection"): the screen behind "Voor een gelegenheid" in the heart's save sheet.
//   screen 1: nine occasions in a 3x3 grid in the client's order (NL / EN), no icons, no "Optioneel" / "Volgende" / "Resultaten tonen",
//             "Bekijk alle gelegenheden" below, fixed red "Opslaan" disabled until a choice; selected = light-red fill, red border, check
//   screen 2: the occasion library alphabetically, grouped by initial letter (small headings, compact rows, subtle dividers)
//   one selection kept across both screens; saving stores the mapped occasion key (guest store), the person route still works.
// Real browser, NL + EN, 320 / 390 / 1280 px, light + dark; every API call answered inside the browser.
//   APP=http://localhost:3100 node scripts/verify-save-occasion-1dec.mjs     (WIDTHS=320,390,1280 default; ENGINE / DEVICE supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/save-occasion-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LOC = { id: 'loc-1', name: 'Soulfood Originals', city: { name: 'Haarlem' }, active: true, availability_state: 'live', service_location: [] };
const GIFT = { id: 'surprise', status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, location: LOC, inclusions: [], home_delivery: null,
  type: 'offer', title_nl: 'Proeverij voor twee', title_en: 'Tasting for two', price_cents: 4750, usage_options: ['on_site'] };
// a slice of the live occasion library (give_taxonomy_items, group occasion, active), in its display order
const OCC = [
  ['other_occasion', 'Universeel', 'Any occasion', 'help-circle'], ['occasion.kerstmis', 'Kerstmis', 'Christmas'], ['occasion.dag_van_de_leraar', 'Dag van de Leraar', 'Teacher Appreciation Day'],
  ['occasion.dierendag', 'Dierendag', 'Animal Day'], ['birthday', 'Verjaardag', 'Birthday', 'gift'], ['occasion.huwelijksjubileum', 'Huwelijksjubileum', 'Wedding Anniversary'],
  ['occasion.relatiejubileum', 'Relatiejubileum', 'Relationship Anniversary'], ['occasion.bruiloft', 'Bruiloft', 'Wedding'], ['occasion.geslaagd', 'Geslaagd', 'Passed an Exam'],
  ['occasion.diploma_behaald', 'Diploma behaald', 'Graduation'], ['occasion.nieuwe_woning', 'Nieuwe woning', 'New Home'], ['occasion.geboorte', 'Geboorte', 'New Baby'],
  ['thank_you', 'Bedankt', 'Thank you', 'heart'], ['occasion.afscheid', 'Afscheid', 'Farewell'], ['get_well', 'Beterschap', 'Get well soon', 'plus'], ['occasion.sorry', 'Sorry', 'I’m Sorry'],
  ['just_because', 'Zomaar', 'Just because', 'heart'], ['occasion.oud_nieuw', 'Oud & Nieuw', 'New Year’s Eve'],
].map(([system_key, label_nl, label_en, icon_key], i) => ({ id: `o${i}`, system_key, label_nl, label_en, icon_key: icon_key ?? null, display_order: i }));
const GRID = {
  nl: ['Verjaardag', 'Bedankt', 'Zomaar', 'Geboorte', 'Huwelijk', 'Jubileum', 'Beterschap', 'Nieuwe woning', 'Geslaagd'],
  en: ['Birthday', 'Thank you', 'Just because', 'New baby', 'Wedding', 'Anniversary', 'Get well soon', 'New home', 'Graduation'],
};
const KEYS = ['birthday', 'thank_you', 'just_because', 'occasion.geboorte', 'occasion.bruiloft', 'occasion.relatiejubileum', 'get_well', 'occasion.nieuwe_woning', 'occasion.geslaagd'];
const T = {
  nl: { forOcc: 'Voor een gelegenheid', title: 'Gelegenheid koppelen', all: 'Bekijk alle gelegenheden', allTitle: 'Alle gelegenheden', save: 'Opslaan', banned: /Optioneel|Volgende|Resultaten tonen|Niet nu/ },
  en: { forOcc: 'For an occasion', title: 'Link an occasion', all: 'View all occasions', allTitle: 'All occasions', save: 'Save', banned: /Optional|\bNext\b|Show results|Not now/ },
};

const browser = await engine.launch();
async function open({ width, locale, theme }) {
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    window.__rgba = (c) => { const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const x = cv.getContext('2d'); x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  }, { l: locale, th: theme });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/gifts/surprise') return json(GIFT);
    if (p === '/api/lg/give/taxonomy') return json({ categories: [], occasions: OCC, wishes: [], attribute_groups: [], goals: [], relationships: [], taxonomyVersion: 'v1' });
    if (/^\/api\/lg\/locations\/[^/]+\/menu$/.test(p)) return json({ formats: [], photo_menu: null, structured_menu: null });
    if (p === '/api/business/me') return json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => flat(await page.locator(sel).first().innerText().catch(() => ''));
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lg-guest-favorites') || '{}')?.state?.items ?? []);
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const reddish = (c) => c[3] > 0 && c[0] > 150 && c[0] - c[1] > 100 && c[0] - c[2] > 100;
const rgba = (page, loc, prop) => loc.evaluate((e, p) => window.__rgba(getComputedStyle(e)[p]), prop);

async function openSheet(page) {
  await page.goto(`${APP}/gift/surprise`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
  await page.getByTestId('gift-like').waitFor({ timeout: 60000 });
  await page.getByTestId('gift-like').click();
  await page.getByTestId('fav-for-occasion').waitFor({ timeout: 8000 });
}

const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    for (const locale of ['nl', 'en']) {
      const L = T[locale]; const tag = `${theme} ${width}px ${locale}`;
      const { ctx, page, errs } = await open({ width, locale, theme });
      await openSheet(page);
      ok((await txt(page, '[data-testid=fav-for-occasion]')).startsWith(L.forOcc), `${tag} entry "${L.forOcc}"`);
      await page.getByTestId('fav-for-occasion').click();
      await page.getByTestId('fav-occasion-grid').waitFor({ timeout: 8000 });

      // ── screen 1 ──
      ok((await txt(page, '[data-testid=fav-occasion-title]')) === L.title, `${tag} title "${L.title}"`);
      const tiles = page.getByTestId('fav-occasion');
      const labels = (await tiles.allInnerTexts()).map(flat);
      ok(JSON.stringify(labels) === JSON.stringify(GRID[locale]), `${tag} grid order ${labels.join(', ')}`);
      ok(JSON.stringify(await tiles.evaluateAll((els) => els.map((e) => e.dataset.occasion))) === JSON.stringify(KEYS), `${tag} grid maps to the library keys`);
      const boxes = await tiles.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), h: r.height }; }));
      const rowsY = [...new Set(boxes.map((b) => b.y))]; const colsX = [...new Set(boxes.map((b) => b.x))];
      ok(rowsY.length === 3 && colsX.length === 3 && boxes.every((b) => b.h <= 56), `${tag} compact 3x3 grid (${rowsY.length} rows x ${colsX.length} cols, max h ${Math.max(...boxes.map((b) => b.h))})`);
      ok(await page.locator('[data-testid=fav-occasion-grid] svg:not(.lucide-chevron-right)').count() === 0, `${tag} no icons on the tiles`);
      const sheetText = await txt(page, '[role=dialog]');
      ok(!L.banned.test(sheetText), `${tag} no Optioneel / Volgende / Resultaten tonen`);
      ok((await txt(page, '[data-testid=fav-all-occasions]')) === L.all, `${tag} "${L.all}" below the grid`);
      const save = page.getByTestId('fav-save');
      ok((await txt(page, '[data-testid=fav-save]')) === L.save && await save.isDisabled(), `${tag} "${L.save}" disabled until a choice`);
      ok(reddish(await rgba(page, save, 'backgroundColor')), `${tag} red save button`);
      const sb = await save.boundingBox(); const vh = page.viewportSize().height;
      ok(sb && sb.y + sb.height <= vh + 1, `${tag} save button in view (fixed)`);

      // select in the grid
      await tiles.nth(4).click(); await page.waitForTimeout(350); // the tile animates its colours (transition-colors)
      ok(await tiles.nth(4).getAttribute('aria-pressed') === 'true' && await page.getByTestId('fav-occasion-check').count() === 1, `${tag} selected tile has a check`);
      ok(reddish(await rgba(page, tiles.nth(4), 'borderTopColor')) && !reddish(await rgba(page, tiles.nth(0), 'borderTopColor')), `${tag} selected tile red border`);
      const selBg = await rgba(page, tiles.nth(4), 'backgroundColor'); const unBg = await rgba(page, tiles.nth(0), 'backgroundColor');
      ok(JSON.stringify(selBg) !== JSON.stringify(unBg) && (theme === 'dark' || selBg[0] > selBg[2]), `${tag} selected tile light-red fill (${selBg})`);
      ok(!(await save.isDisabled()), `${tag} save enabled after a choice`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-grid.png` });

      // ── screen 2: alphabetical, grouped, selection kept ──
      await page.getByTestId('fav-all-occasions').click();
      await page.getByTestId('fav-occasion-all').waitFor({ timeout: 5000 });
      ok((await txt(page, '[data-testid=fav-occasion-title]')) === L.allTitle, `${tag} screen 2 title "${L.allTitle}"`);
      const rows = page.getByTestId('fav-occasion-row');
      const rowLabels = (await rows.allInnerTexts()).map(flat);
      const sorted = [...rowLabels].sort(new Intl.Collator(locale, { sensitivity: 'base' }).compare);
      ok(rowLabels.length === OCC.length && JSON.stringify(rowLabels) === JSON.stringify(sorted), `${tag} all ${OCC.length} occasions alphabetical`);
      const letters = (await page.getByTestId('fav-occasion-letter').allInnerTexts()).map(flat);
      const expectedLetters = [...new Set(rowLabels.map((s) => s.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase()))];
      ok(JSON.stringify(letters) === JSON.stringify(expectedLetters), `${tag} letter headings ${letters.join('')}`);
      ok(rowLabels.includes(locale === 'nl' ? 'Andere gelegenheid' : 'Other occasion'), `${tag} library labels from the dictionary`);
      const rowH = await rows.first().evaluate((e) => e.getBoundingClientRect().height);
      ok(rowH <= 48, `${tag} compact rows (${Math.round(rowH)}px)`);
      ok(await page.locator('[data-testid=fav-occasion-all] svg').count() === 1, `${tag} no icons in the list (only the selection check)`);
      const selRow = page.locator('[data-testid=fav-occasion-row][aria-pressed=true]');
      ok(await selRow.count() === 1 && await selRow.getAttribute('data-occasion') === 'occasion.bruiloft', `${tag} grid choice kept on screen 2`);
      ok(!(await save.isDisabled()), `${tag} save stays enabled on screen 2`);
      ok(!T[locale].banned.test(await txt(page, '[role=dialog]')), `${tag} screen 2: no Optioneel / Volgende`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-all.png` });
      // pick one outside the grid, go back: no tile selected, the row hints the choice
      await page.locator('[data-testid=fav-occasion-row][data-occasion="occasion.dierendag"]').click();
      ok(await page.locator('[data-testid=fav-occasion-row][aria-pressed=true]').count() === 1, `${tag} one selection only`);
      await page.getByRole('button', { name: /^(Terug|Back)$/ }).first().click();
      await page.getByTestId('fav-occasion-grid').waitFor({ timeout: 5000 });
      ok(await page.locator('[data-testid=fav-occasion][aria-pressed=true]').count() === 0 && (await txt(page, '[data-testid=fav-all-selected]')) === (locale === 'nl' ? 'Dierendag' : 'Animal Day'), `${tag} back on screen 1 the list choice is kept`);
      ok(await noH(page), `${tag} no horizontal scroll`);
      await save.click();
      await page.getByTestId('fav-done').waitFor({ timeout: 8000 });
      let items = await saved(page);
      ok(items.length === 1 && items[0].occasion_key === 'occasion.dierendag' && !items[0].person_name, `${tag} saved with the occasion (${JSON.stringify(items)})`);

      // ── grid choice saves its mapped key ──
      await page.getByTestId('fav-keep-browsing').click();
      await page.evaluate(() => localStorage.removeItem('lg-guest-favorites'));
      await openSheet(page);
      await page.getByTestId('fav-for-occasion').click();
      await page.getByTestId('fav-occasion').nth(5).click();
      await page.getByTestId('fav-save').click();
      await page.getByTestId('fav-done').waitFor({ timeout: 8000 });
      items = await saved(page);
      ok(items.some((i) => i.occasion_key === 'occasion.relatiejubileum'), `${tag} "${GRID[locale][5]}" saves occasion.relatiejubileum`);

      // ── person route: optional occasion on the same grid ──
      await page.getByTestId('fav-keep-browsing').click();
      await page.evaluate(() => localStorage.removeItem('lg-guest-favorites'));
      await openSheet(page);
      await page.getByTestId('fav-for-someone').click();
      await page.getByTestId('fav-new-name').click();
      await page.locator('[role=dialog] input').fill('Anna');
      await page.getByRole('button', { name: locale === 'nl' ? 'Toevoegen' : 'Add', exact: true }).click();
      await page.getByTestId('fav-next').click();
      await page.getByTestId('fav-occasion-grid').waitFor({ timeout: 5000 });
      ok(!(await page.getByTestId('fav-save').isDisabled()), `${tag} person route: occasion optional`);
      await page.getByTestId('fav-occasion').nth(0).click();
      await page.getByTestId('fav-save').click();
      await page.getByTestId('fav-done').waitFor({ timeout: 8000 });
      items = await saved(page);
      ok(items.length === 1 && items[0].person_name === 'Anna' && items[0].occasion_key === 'birthday', `${tag} person route saves person + occasion (${JSON.stringify(items)})`);

      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`verify-save-occasion-1dec: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fail ? 1 : 0);
