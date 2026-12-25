// Geven | UI & Stories Update V2 (client brief, Dec 2026) in a real browser: lower hero whose photo follows the hero calendar (only the
// image changes), the Stories row "Maak er een moment van" directly under the hero (existing story circles + viewer, "Bekijk alles" ->
// all stories, Iets tastbaars included, hidden when the region has no stories), "Iets te vieren?" with exactly three cards (no Bedankje,
// countdown only with a real date, arrow -> all occasions), calendar + "Uitnodiging maken" unchanged directly below.
// NL + EN, 320 / 390 / 1280 px, light + dark. Production build; every API call is mocked in the browser (nothing leaves localhost).
//   APP=http://localhost:3203 node scripts/verify-geven-ui-stories.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en THEMES=light,dark)
//   Geven V2 is a preview: build the app with NEXT_PUBLIC_GEVEN_V2=1 for this suite (without it the previous Give page is shown).
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3203';
const SHOTS = process.env.SHOTS || '/tmp/geven-ui-stories-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const IMG = (n) => `http://localhost:3001/test-img/${n}.png`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const G = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (id, gift) => ({ id, gift_id: G(gift), media_type: 'photo', photo_url: IMG(id), business_name: 'Zaak', business: { name: 'Zaak', logo_url: null, location_id: 'l1' }, text_position: 'bottom_left', headline: { nl: `Kop ${id}`, en: `Headline ${id}` }, description: { nl: null, en: null } });
const theme = (id, slug, nl, en, category, posts) => ({ id, slug, name: { nl, en }, description: { nl: null, en: null }, thumbnail_url: IMG(`t-${id}`), cover_url: IMG(`t-${id}`), category, view_version: 1, posts });
const THEMES = {
  area: { id: 'area-h', name: { nl: 'Regio Haarlem', en: 'Haarlem region' } },
  themes: [
    theme('th-date', 'date-night', 'Date Night', 'Date Night', 'eat_drink', [post('p1', 1), post('p2', 2)]),
    theme('th-self', 'tijd-voor-jezelf', 'Tijd voor jezelf', 'Time for yourself', 'services_care', [post('p3', 3)]),
    theme('th-tast', 'iets-tastbaars', 'Iets tastbaars', 'Something tangible', 'shops', [post('p4', 4)]),
  ],
};
const occ = (key, nl, en, img, countdown_days = null) => ({ key, title: { nl: `${nl}cadeaus`, en: `${en} gifts` }, tile_label: { nl, en }, banner_title: { nl, en }, banner_text: { nl: null, en: null }, tile_image_url: img, banner_image_url: null, countdown_days });
const OCCASIONS = [
  occ('kerst', 'Kerst', 'Christmas', '/give-home/occ-christmas.jpg', 15),
  occ('verjaardag', 'Verjaardag', 'Birthday', '/give-home/occ-birthday.jpg'),
  occ('bedankje', 'Bedankje', 'Thank you', '/give-home/occ-thank-you.jpg'),
  occ('jubileum', 'Jubileum', 'Anniversary', '/give-home/occ-jubileum.jpg'),
];
const CATS = [['3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', 'Shops', 'Winkels'], ['9a3dae7b-2340-4373-bc39-fe41027f59f3', 'Eat & Drink', 'Eten & Drinken']]
  .map(([id, name, nameNl], i) => ({ id, name, name_nl: nameNl, name_en: name, is_active: true, sort_order: i + 1, subcategories: [] }));
const T = {
  nl: { cta: 'Help me kiezen', stories: 'Maak er een moment van', all: 'Bekijk alles', celebrate: 'Iets te vieren?', tiles: ['Kerst', 'Verjaardag', 'Jubileum'], days: '15 dagen', cal: 'Jouw cadeaukalender', invite: 'Uitnodiging maken', names: ['Date Night', 'Tijd voor jezelf', 'Iets tastbaars'] },
  en: { cta: 'Help me choose', stories: 'Make it a moment', all: 'View all', celebrate: 'Something to celebrate?', tiles: ['Christmas', 'Birthday', 'Anniversary'], days: '15 days', cal: 'Your gift calendar', invite: 'Create invitation', names: ['Date Night', 'Time for yourself', 'Something tangible'] },
};

const browser = await chromium.launch();
async function open({ width, locale, theme: th = 'light', now = '2026-12-10T10:00:00+01:00', themes = THEMES, occasions = OCCASIONS, height = 900 }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.clock.setFixedTime(new Date(now));
  await ctx.addInitScript(({ l, t }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', t); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, { l: locale, t: th });
  const themeCalls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (url.pathname.startsWith('/test-img/')) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PNG });
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/discover/themes') { themeCalls.push(Object.fromEntries(url.searchParams)); return json(themes); }
    if (p === '/api/lg/occasion-pages') return json({ occasions });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/lg/regions') return json({ regions: [] });
    if (p === '/api/categories') return json(CATS);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/business/me' || p === '/api/customer/me') return json({ error: 'x' }, 401);
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(20000);
  return { ctx, page, errs, themeCalls };
}
const box = (page, sel) => page.locator(sel).first().boundingBox();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1
  && [...document.querySelectorAll('[data-testid=give-hero] *, [data-testid=give-hero-widgets] *, [data-testid=all-stories] *')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX !== 'visible'));

const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
const LOCALES = (process.env.LOCALES || 'nl,en').split(',');
const THEMES_ = (process.env.THEMES || 'light,dark').split(',');

for (const width of WIDTHS) {
  for (const locale of LOCALES) {
    for (const th of THEMES_) {
      const L = T[locale]; const tag = `${width}px ${locale} ${th}`;
      const { ctx, page, errs, themeCalls } = await open({ width, locale, theme: th });
      await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
      await page.getByTestId('give-stories').waitFor().catch(() => {});
      await page.getByTestId('give-occasion-tile-kerst').waitFor().catch(() => {});
      await page.waitForTimeout(700); // entrance animation (8 px slide) settled before measuring
      ok(await page.evaluate((t) => document.documentElement.classList.contains('dark') === (t === 'dark'), th), `${tag} ${th} mode active`);
      // 01 Hero
      const hero = page.getByTestId('give-hero');
      ok(await hero.getAttribute('data-hero-moment') === 'christmas', `${tag} hero moment = christmas on 10 Dec`);
      ok((await page.getByTestId('give-hero-photo').getAttribute('src') ?? '').includes('hero-box.jpg'), `${tag} Christmas hero photo`);
      ok((await page.getByTestId('give-help-me-choose').innerText()).includes(L.cta) && (await page.getByTestId('give-help-me-choose').getAttribute('href')) === '/give/wish', `${tag} hero keeps "${L.cta}" -> /give/wish`);
      const heroBox = await hero.boundingBox();
      const maxHero = width < 360 ? 260 : width < 640 ? 240 : width < 1024 ? 300 : 360;
      ok(heroBox && heroBox.height <= maxHero, `${tag} hero lower (${Math.round(heroBox?.height)} <= ${maxHero}; was 280 / 340 / 420)`);
      ok(await page.evaluate(() => [...document.querySelectorAll('[data-testid=give-hero] h1, [data-testid=give-hero] p')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `${tag} no clipped hero text`);
      // 02 Stories
      const stories = await box(page, '[data-testid=give-stories]');
      ok(stories && heroBox && stories.y >= heroBox.y + heroBox.height - 1 && stories.y - (heroBox.y + heroBox.height) < 40, `${tag} Stories row directly below the hero`);
      ok((await page.getByTestId('give-stories').innerText()).includes(L.stories), `${tag} Stories title "${L.stories}"`);
      const allLink = page.getByTestId('give-stories-all');
      ok((await allLink.innerText()).includes(L.all) && (await allLink.getAttribute('href')) === '/give/stories', `${tag} "${L.all}" -> /give/stories`);
      const names = await page.locator('[data-testid=give-stories] [data-testid=discover-theme-title]').allInnerTexts();
      ok(JSON.stringify(names) === JSON.stringify(L.names), `${tag} stories in order incl. Iets tastbaars ${JSON.stringify(names)}`);
      ok(await page.getByTestId('give-stories-row').evaluate((e) => getComputedStyle(e).overflowX === 'auto'), `${tag} Stories row swipeable (horizontal scroll)`);
      ok(themeCalls.length > 0 && themeCalls.every((c) => c.world !== 'kids') && themeCalls.some((c) => c.city === 'Haarlem' || c.area_id || c.lat), `${tag} stories requested for the selected region ${JSON.stringify(themeCalls[0])}`);
      // 03 Iets te vieren?
      const occBox = await box(page, '[data-testid=give-occasions-widget]');
      ok(occBox && stories && occBox.y >= stories.y + stories.height - 1, `${tag} "Iets te vieren?" below the Stories row`);
      ok((await page.getByTestId('give-occasions-widget').innerText()).includes(L.celebrate) && !(await page.getByTestId('give-occasions-widget').innerText()).includes(locale === 'nl' ? 'Binnenkort' : 'Upcoming'), `${tag} title "${L.celebrate}"`);
      const tiles = await page.locator('[data-testid^=give-occasion-tile-]').allInnerTexts();
      ok(tiles.length === 3 && L.tiles.every((x, i) => tiles[i].startsWith(x)), `${tag} exactly three cards ${JSON.stringify(tiles)}`);
      ok(await page.getByTestId('give-occasion-tile-bedankje').count() === 0, `${tag} no Bedankje`);
      ok(await page.getByTestId('give-occasion-countdown').count() === 1 && (await page.getByTestId('give-occasion-countdown').innerText()) === L.days, `${tag} countdown only on Kerst (${L.days})`);
      const tileBoxes = await Promise.all(['kerst', 'verjaardag', 'jubileum'].map((k) => box(page, `[data-testid=give-occasion-tile-${k}]`)));
      const row = await box(page, '[data-testid=give-occasions-row]');
      ok(tileBoxes.every((b) => b && row && b.x >= row.x - 1 && b.x + b.width <= row.x + row.width + 1 && b.height >= 44), `${tag} all three cards visible without scrolling`);
      ok((await page.getByTestId('give-occasion-tile-jubileum').getAttribute('href')).startsWith('/give/wish?occasion=anniversary'), `${tag} Jubileum opens Give with anniversary`);
      ok((await page.getByTestId('give-occasions-all').getAttribute('href')) === '/give/occasions', `${tag} arrow -> all occasions`);
      // 04 calendar + invitation
      const cal = await box(page, '[data-testid=give-calendar-widget]'); const inv = await box(page, '[data-testid=give-invite-widget]');
      ok((await page.getByTestId('give-calendar-widget').innerText()).includes(L.cal) && (await page.getByTestId('give-invite-widget').innerText()).includes(L.invite), `${tag} calendar + "${L.invite}" kept`);
      ok(cal && inv && inv.y >= cal.y + cal.height - 1 && inv.y - (cal.y + cal.height) < 24 && Math.abs(inv.x - cal.x) < 2, `${tag} invitation directly below the calendar`);
      ok(await noHScroll(page), `${tag} no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/give-${width}-${locale}-${th}.png`, fullPage: true });
      // story viewer from the Give row
      await page.locator('[data-testid=give-stories] [data-testid=discover-theme-circle]').first().click();
      await page.getByTestId('theme-viewer').waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('theme-viewer').count() === 1, `${tag} tapping a story opens the existing viewer`);
      await page.keyboard.press('Escape');
      await page.getByTestId('theme-viewer').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
      // Bekijk alles
      await page.getByTestId('give-stories-all').click();
      await page.waitForURL(/\/give\/stories$/).catch(() => {});
      await page.locator('[data-testid=all-stories-list] [data-testid=discover-theme-item]').first().waitFor().catch(() => {});
      ok((await page.locator('h1').innerText()).includes(L.stories), `${tag} all-stories page title`);
      ok(await page.locator('[data-testid=all-stories-list] [data-testid=discover-theme-item]').count() === 3, `${tag} all-stories lists every available story`);
      ok(await noHScroll(page), `${tag} all-stories no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/stories-${width}-${locale}-${th}.png` });
      await page.getByTestId('all-stories-back').click();
      await page.waitForURL(/\/give$/).catch(() => {});
      ok(new URL(page.url()).pathname === '/give', `${tag} back returns to Give`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// Hero calendar: only the image changes with the date (390 px NL).
for (const [now, moment, file] of [['2027-01-15T10:00:00+01:00', 'winter', 'hero-box.jpg'], ['2027-02-10T10:00:00+01:00', 'valentine', 'banner-bedankje.jpg'], ['2027-03-20T10:00:00+01:00', 'easter', 'banner-bedankje.jpg'], ['2027-07-10T10:00:00+02:00', 'summer', 'banner-verjaardag.jpg'], ['2027-10-01T10:00:00+02:00', 'autumn', 'banner-verjaardag.jpg']]) {
  // the server computes Admin countdowns per day; out of season Kerst is far away
  const occasions = moment === 'christmas' ? OCCASIONS : OCCASIONS.map((o) => (o.key === 'kerst' ? { ...o, countdown_days: 280 } : o));
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl', now, occasions });
  await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
  await page.getByTestId('give-hero-photo').waitFor().catch(() => {});
  await page.getByTestId('give-occasion-tile-verjaardag').waitFor().catch(() => {});
  ok(await page.getByTestId('give-hero').getAttribute('data-hero-moment') === moment, `${now.slice(0, 10)} hero moment ${moment}`);
  ok((await page.getByTestId('give-hero-photo').getAttribute('src') ?? '').includes(file), `${now.slice(0, 10)} hero photo ${file}`);
  ok((await page.getByTestId('give-help-me-choose').innerText()).includes('Help me kiezen') && (await page.locator('[data-testid=give-hero] h1').innerText()).length > 5, `${now.slice(0, 10)} same copy + CTA`);
  if (moment === 'easter') {
    // out of season: personal occasions first; Kerst is more than 120 days away, so Bedankje fills the third slot and Kerst stays under the arrow
    const tiles = await page.locator('[data-testid^=give-occasion-tile-]').allInnerTexts();
    ok(tiles.length === 3 && tiles[0].startsWith('Verjaardag') && tiles[1].startsWith('Jubileum') && tiles[2].startsWith('Bedankje') && !tiles.join(' ').includes('Kerst'), `${now.slice(0, 10)} out-of-season order ${JSON.stringify(tiles)}`);
  }
  ok(errs.length === 0, `${now.slice(0, 10)} no page errors`);
  await page.screenshot({ path: `${SHOTS}/hero-${moment}.png` });
  await ctx.close();
}

// No stories in the region: the whole row (title + Bekijk alles) is hidden; the all-stories page shows its empty state.
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl', themes: { area: THEMES.area, themes: [] } });
  await page.goto(`${APP}/give`, { waitUntil: 'networkidle' });
  await page.getByTestId('give-occasion-tile-kerst').waitFor().catch(() => {});
  await page.waitForTimeout(500);
  ok(await page.getByTestId('give-stories').count() === 0 && await page.getByTestId('give-stories-all').count() === 0, 'empty region: no Stories row');
  const heroBox = await box(page, '[data-testid=give-hero]'); const occBox = await box(page, '[data-testid=give-occasions-widget]');
  ok(occBox.y - (heroBox.y + heroBox.height) < 30, 'empty region: no empty gap under the hero');
  await page.goto(`${APP}/give/stories`, { waitUntil: 'networkidle' });
  await page.getByTestId('all-stories-empty').waitFor().catch(() => {});
  ok(await page.getByTestId('all-stories-empty').count() === 1, 'empty region: all-stories empty state');
  ok(errs.length === 0, 'empty region: no page errors');
  await ctx.close();
}

// Kids world: Kids Give is its own screen; the regular Stories row never appears there.
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await page.goto(`${APP}/kids/give`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  ok(await page.getByTestId('give-stories').count() === 0, 'Kids Give: no regular Stories row');
  ok(errs.length === 0, `Kids Give: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(`\nverify-geven-ui-stories: ${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
