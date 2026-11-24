// Admin -> Taxonomy -> Occasions -> "Reveal copy" editor (Gift Reveal V10), in a real browser against the admin `next start` build.
// Every API call is mocked with state (a save changes the next read); nothing leaves localhost.
// Run: in admin `npx next build && npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-occasion-reveal.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-occasion-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };

const side = (t) => ({ overline: `${t} OVERLINE`, headline_black: `${t} zwart`, headline_accent: `${t} rood`, preview_label: `${t} LABEL`, preview_text: `${t} tekst` });
const items = [
  { id: 'it-gen', group: 'occasion', system_key: 'other_occasion', label_nl: 'Universeel', label_en: 'Any occasion', active: true, display_order: 0, updated_at: '2026-11-11T10:00:00Z', reference_count: 3 },
  { id: 'it-bday', group: 'occasion', system_key: 'birthday', label_nl: 'Verjaardag', label_en: 'Birthday', active: true, display_order: 13, updated_at: '2026-11-11T10:00:00Z', reference_count: 9 },
];
const initialState = () => ({
  categories: [{ key: 'occasion_category.general', label_nl: 'Algemeen', label_en: 'General', display_order: 0, active: true }, { key: 'occasion_category.birthdays', label_nl: 'Verjaardag & jubileum', label_en: 'Birthdays & anniversaries', display_order: 2, active: true }],
  reveal: {
    'it-gen': { reveal_key: 'occasion.general', category_key: 'occasion_category.general', icon_asset: '00_general.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', copy: { nl: side('NL gen'), en: side('EN gen') }, shortcut_rank: null, content_version: 1, updated_at: '2026-11-11T10:00:00.000001+00:00' },
    'it-bday': { reveal_key: 'occasion.verjaardag', category_key: 'occasion_category.birthdays', icon_asset: '13_verjaardag.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', copy: { nl: side('NL bday'), en: side('EN bday') }, shortcut_rank: 1, content_version: 3, updated_at: '2026-11-11T10:00:00.000002+00:00' },
  },
});
let state = initialState();
const puts = [];
let conflictNext = false;
const list = () => ({ categories: state.categories, items: items.map((i) => ({ item_id: i.id, system_key: i.system_key, label_nl: i.label_nl, label_en: i.label_en, active: i.active, display_order: i.display_order, reveal: state.reveal[i.id] ?? null })), icons: ['00_general.svg', '13_verjaardag.svg'] });

const browser = await chromium.launch();
async function run(width, height, tag) {
  state = initialState();
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  const leaks = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
      if (p === '/api/admin/give/taxonomy') return json(items);
      if (p === '/api/admin/main-categories' || p === '/api/admin/category-labels') return json([]);
      if (p === '/api/admin/give/occasion-reveal') return json(list());
      const m = p.match(/^\/api\/admin\/give\/occasion-reveal\/(.+)$/);
      if (m && req.method() === 'PUT') {
        const body = req.postDataJSON(); puts.push({ id: m[1], body });
        if (conflictNext) { conflictNext = false; return json({ error: 'This occasion was changed since you loaded it' }, 409); }
        const cur = state.reveal[m[1]];
        state.reveal[m[1]] = { ...cur, ...body, content_version: cur.content_version + 1, updated_at: new Date().toISOString() };
        return json(state.reveal[m[1]]);
      }
      return json([]);
    }
    if (url.hostname !== 'localhost') { leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${ADMIN}/lg-admin/taxonomy?tab=occasions`);
  await page.getByText('Birthday').first().waitFor({ timeout: 25000 });
  const buttons = page.locator('[data-testid=tax-reveal-edit]');
  check(`${tag} occasions list shows a "Reveal copy" button per occasion`, await buttons.count() === 2, String(await buttons.count()));
  await page.screenshot({ path: `${SHOTS}/${tag}-list.png`, fullPage: true });

  await buttons.nth(1).click();
  const ed = page.locator('[data-testid=reveal-editor]');
  await ed.waitFor();
  check(`${tag} editor opens with the saved NL copy`, await page.inputValue('[data-testid=reveal-nl-overline]') === 'NL bday OVERLINE');
  check(`${tag} editor shows key and version`, (await ed.innerText()).includes('occasion.verjaardag') && (await ed.innerText()).includes('version 3'));
  check(`${tag} preview mirrors the copy`, (await page.locator('[data-testid=reveal-preview]').innerText()).includes('NL bday zwart'));
  check(`${tag} editor fits the screen (no sideways scroll)`, await page.evaluate(() => { const e = document.querySelector('[data-testid=reveal-editor]'); return e.scrollWidth <= e.clientWidth + 1; }));
  await page.waitForTimeout(500); // the panel slides in from the right: measure after the animation
  const saveBox = await page.locator('[data-testid=reveal-save]').boundingBox();
  check(`${tag} Save button reachable on screen`, !!saveBox && saveBox.y + saveBox.height <= height + 1 && saveBox.x >= 0 && saveBox.x + saveBox.width <= width + 1, JSON.stringify(saveBox));

  // validation: empty required EN field -> flagged, switches to EN tab, nothing sent
  await page.click('[data-testid=reveal-tab-en]');
  await page.fill('[data-testid=reveal-en-headline_black]', '');
  await page.click('[data-testid=reveal-tab-nl]');
  const before = puts.length;
  await page.click('[data-testid=reveal-save]');
  await page.waitForTimeout(300);
  check(`${tag} empty required field blocks the save`, puts.length === before);
  check(`${tag} the editor jumps to the tab with the error`, await page.getAttribute('[data-testid=reveal-tab-en]', 'aria-selected') === 'true');
  await page.fill('[data-testid=reveal-en-headline_black]', 'Today is');

  // live preview + save
  await page.click('[data-testid=reveal-tab-nl]');
  await page.fill('[data-testid=reveal-nl-overline]', 'JOUW DAG');
  check(`${tag} preview updates while typing`, (await page.locator('[data-testid=reveal-preview]').innerText()).includes('JOUW DAG'));
  await page.click('[data-testid=reveal-save]');
  await page.locator('[data-testid=reveal-saved]').waitFor({ timeout: 8000 });
  const last = puts.at(-1);
  check(`${tag} save sends the edited copy for this occasion`, last?.id === 'it-bday' && last.body.copy.nl.overline === 'JOUW DAG' && last.body.copy.en.headline_black === 'Today is');
  check(`${tag} save sends the version Admin opened (concurrency guard)`, last?.body.expected_updated_at === '2026-11-11T10:00:00.000002+00:00', last?.body.expected_updated_at);
  check(`${tag} save keeps the shortcut rank`, Number(last?.body.shortcut_rank) === 1);
  await page.screenshot({ path: `${SHOTS}/${tag}-saved.png` });
  await ed.locator('button', { hasText: /Close|Sluiten/ }).last().click();

  // reopen -> the saved copy comes back; then a concurrent edit is explained
  await buttons.nth(1).click();
  await ed.waitFor();
  check(`${tag} reopening shows the saved copy`, await page.inputValue('[data-testid=reveal-nl-overline]') === 'JOUW DAG');
  conflictNext = true;
  await page.fill('[data-testid=reveal-nl-preview_text]', 'Kaarsjes uit.');
  await page.click('[data-testid=reveal-save]');
  await page.locator('[data-testid=reveal-error]').waitFor({ timeout: 8000 });
  check(`${tag} a concurrent change is explained, not overwritten`, (await page.locator('[data-testid=reveal-error]').innerText()).includes('Someone changed'));
  await page.screenshot({ path: `${SHOTS}/${tag}-conflict.png` });
  check(`${tag} no crash, nothing external`, errors.length === 0 && leaks.length === 0, [...errors, ...leaks].join('; '));
  await ctx.close();
}
await run(1440, 900, 'desktop');
await run(1024, 768, 'tablet');
await run(390, 844, 'phone');
await browser.close();
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
