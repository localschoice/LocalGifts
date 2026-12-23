// Migration 272: Home seasonal carousels around a moving holiday. Admin list shows each holiday row's next window and the
// "running but hidden" note; the editor creates a holiday row (holiday + days before/after) and switches a row to fixed dates.
// Backend mocked. Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-carousel-holidays.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-carousel-holiday-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; if (!c) console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); };

const base = { subtitle_nl: null, subtitle_en: null, see_all_href: '/discover', background_image_url: null, active: true, trail_days: 0 };
const LIST = {
  available: true,
  holidays_supported: true,
  holiday_options: [
    { key: 'valentines_day', name: { nl: 'Valentijnsdag', en: "Valentine's Day" }, next_date: '2027-02-14' },
    { key: 'easter', name: { nl: 'Pasen', en: 'Easter' }, next_date: '2027-03-28' },
    { key: 'mothers_day', name: { nl: 'Moederdag', en: "Mother's Day" }, next_date: '2027-05-09' },
    { key: 'fathers_day', name: { nl: 'Vaderdag', en: "Father's Day" }, next_date: '2027-06-20' },
  ],
  carousels: [
    { ...base, id: 'c-sint', kind: 'seasonal', key: 'sinterklaas', title_nl: 'Verras iemand met Sinterklaas', title_en: 'Surprise someone for Sinterklaas', starts_md: null, ends_md: null, holiday_key: 'sinterklaas', lead_days: 21, display_order: 5, linked_gift_count: 0, is_running: true, is_current: false,
      schedule: { type: 'holiday', holiday_key: 'sinterklaas', holiday_name: { nl: 'Sinterklaas', en: 'Sinterklaas' }, lead_days: 21, trail_days: 0, window: { start: '2026-11-14', end: '2026-12-05', holiday_date: '2026-12-05' } } },
    { ...base, id: 'c-kerst', kind: 'seasonal', key: 'kerst', title_nl: 'Verras iemand met kerst', title_en: 'Surprise someone this Christmas', starts_md: '11-15', ends_md: '12-26', holiday_key: null, lead_days: 21, display_order: 10, linked_gift_count: 6, is_running: true, is_current: true,
      schedule: { type: 'fixed', starts_md: '11-15', ends_md: '12-26' } },
    { ...base, id: 'c-pasen', kind: 'seasonal', key: 'pasen', title_nl: 'Verras iemand met Pasen', title_en: 'Surprise someone this Easter', starts_md: null, ends_md: null, holiday_key: 'easter', lead_days: 14, display_order: 40, linked_gift_count: 0, is_running: false, is_current: false,
      schedule: { type: 'holiday', holiday_key: 'easter', holiday_name: { nl: 'Pasen', en: 'Easter' }, lead_days: 14, trail_days: 0, window: { start: '2027-03-14', end: '2027-03-29', holiday_date: '2027-03-28' } } },
    { ...base, id: 'c-suiker', kind: 'seasonal', key: 'suikerfeest', title_nl: 'Verras iemand met Suikerfeest', title_en: 'Surprise someone for Eid al-Fitr', starts_md: null, ends_md: null, holiday_key: 'eid_al_fitr', lead_days: 14, display_order: 30, linked_gift_count: 0, is_running: false, is_current: false,
      schedule: { type: 'holiday', holiday_key: 'eid_al_fitr', holiday_name: { nl: 'Suikerfeest', en: 'Eid al-Fitr' }, lead_days: 14, trail_days: 2, window: null } },
    { ...base, id: 'c-ever', kind: 'evergreen', key: 'blij', title_nl: 'Cadeaus om blij van te worden', title_en: 'Gifts to make someone happy', starts_md: null, ends_md: null, holiday_key: null, lead_days: 21, display_order: 100, linked_gift_count: 3, is_current: true, schedule: null },
  ],
};

const browser = await chromium.launch();
for (const width of [1280, 390]) {
  const tag = `[${width}]`;
  const st = { creates: [], updates: [] };
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', 'en'); });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return route.continue();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/home/carousels' && m === 'GET') return json(LIST);
    if (p === '/api/admin/home/carousels' && m === 'POST') { const b = req.postDataJSON(); st.creates.push(b); return json({ id: 'c-new', ...b }, 201); }
    const one = /^\/api\/admin\/home\/carousels\/([^/]+)$/.exec(p);
    if (one && (m === 'PUT' || m === 'PATCH')) { const b = req.postDataJSON(); st.updates.push({ id: one[1], ...b }); return json({ ...LIST.carousels.find((c) => c.id === one[1]), ...b }); }
    if (one && m === 'GET') return json({ ...LIST.carousels.find((c) => c.id === one[1]), gifts: [] });
    return json({});
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.goto(`${ADMIN}/lg-admin/home-carousels`, { waitUntil: 'networkidle' });
  await page.getByTestId('carousel-row-pasen').waitFor({ timeout: 20000 }).catch(() => {});
  const pasen = await page.getByTestId('carousel-row-pasen').innerText().catch(() => '');
  check(`${tag} holiday row shows the holiday and its next window`, /Easter 28 Mar 2027/.test(pasen) && /shown 14 Mar 2027 to 29 Mar 2027/.test(pasen), pasen);
  const kerst = await page.getByTestId('carousel-row-kerst').innerText().catch(() => '');
  check(`${tag} fixed row keeps its dates`, /11-15 to 12-26 every year/.test(kerst), kerst);
  check(`${tag} the row on Home today is marked`, (await page.getByTestId('carousel-row-kerst').getByTestId('carousel-current').count()) === 1);
  const sint = await page.getByTestId('carousel-row-sinterklaas').innerText().catch(() => '');
  check(`${tag} running row without Gifts says it is hidden until Gifts are linked`, /hidden on Home until Gifts are linked/.test(sint), sint);
  const suiker = await page.getByTestId('carousel-row-suikerfeest').innerText().catch(() => '');
  check(`${tag} a holiday without a known next date says so`, /next date not known yet/.test(suiker), suiker);
  if (width === 1280) await page.screenshot({ path: `${SHOTS}/list.png`, fullPage: true });

  // New seasonal carousel around a holiday
  await page.getByTestId('carousel-new').click();
  await page.getByTestId('carousel-form').waitFor();
  check(`${tag} a new seasonal row starts on "around a holiday"`, (await page.getByTestId('carousel-field-mode').inputValue()) === 'holiday');
  check(`${tag} holiday picker lists the calendar holidays with their next date`, /Mother's Day \/ Moederdag \(next: 9 May 2027\)/.test(await page.getByTestId('carousel-field-holiday_key').innerText()));
  await page.getByTestId('carousel-field-key').fill('vaderdag');
  await page.getByTestId('carousel-field-title_nl').fill('Verras papa op Vaderdag');
  await page.getByTestId('carousel-field-title_en').fill("Surprise Dad on Father's Day");
  await page.getByTestId('carousel-save').click();
  check(`${tag} holiday is required`, (await page.getByTestId('carousel-error-holiday_key').count()) === 1 && st.creates.length === 0);
  await page.getByTestId('carousel-field-holiday_key').selectOption('fathers_day');
  await page.getByTestId('carousel-field-lead_days').fill('121');
  await page.getByTestId('carousel-save').click();
  check(`${tag} days before is range-checked`, (await page.getByTestId('carousel-error-lead_days').count()) === 1 && st.creates.length === 0);
  await page.getByTestId('carousel-field-lead_days').fill('14');
  await page.getByTestId('carousel-field-trail_days').fill('1');
  if (width === 1280) await page.screenshot({ path: `${SHOTS}/new-holiday.png`, fullPage: true });
  await page.getByTestId('carousel-save').click();
  await page.waitForTimeout(500);
  const c = st.creates.at(-1) ?? {};
  check(`${tag} create sends the holiday schedule without fixed dates`, c.holiday_key === 'fathers_day' && c.lead_days === 14 && c.trail_days === 1 && c.starts_md === undefined && c.ends_md === undefined && c.kind === 'seasonal', JSON.stringify(c));
  check(`${tag} create sends no read-only fields`, c.mode === undefined && c.schedule === undefined && c.is_running === undefined);

  // Switch the Easter row to fixed dates
  await page.getByTestId('carousel-row-pasen').getByTestId('carousel-edit').click();
  await page.getByTestId('carousel-form').waitFor();
  check(`${tag} existing holiday row opens on its holiday`, (await page.getByTestId('carousel-field-mode').inputValue()) === 'holiday' && (await page.getByTestId('carousel-field-holiday_key').inputValue()) === 'easter');
  await page.getByTestId('carousel-field-mode').selectOption('fixed');
  await page.getByTestId('carousel-field-starts_md').fill('03-20');
  await page.getByTestId('carousel-field-ends_md').fill('04-10');
  await page.getByTestId('carousel-save').click();
  await page.waitForTimeout(500);
  const u = st.updates.at(-1) ?? {};
  check(`${tag} switching to fixed dates clears the holiday`, u.id === 'c-pasen' && u.holiday_key === null && u.starts_md === '03-20' && u.ends_md === '04-10' && u.lead_days === undefined, JSON.stringify(u));
  check(`${tag} no page errors ${errs.join(' | ')}`, errs.length === 0);
  await ctx.close();
}
await browser.close();
console.log(`verify-admin-carousel-holidays: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
