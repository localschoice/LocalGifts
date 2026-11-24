// Admin -> Give -> Business -> "Hier kom je voor" (ONE MASTER 13 Nov 2026 §08), real browser against the admin `next start` build.
// Every API call is mocked with state; nothing leaves localhost.
// Run: in admin `npx next build && npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-find-here.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-find-here-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };
const OPTIONS = [
  { id: 'o-din', kind: 'offer', key: 'dinner', label_nl: 'Uit eten / Diner', label_en: 'Dinner', display_order: 1 },
  { id: 'o-lun', kind: 'offer', key: 'lunch', label_nl: 'Lunch & brunch', label_en: 'Lunch & brunch', display_order: 2 },
  { id: 'c-it', kind: 'cuisine', key: 'italian', label_nl: 'Italiaans', label_en: 'Italian', display_order: 1 },
  { id: 'c-med', kind: 'cuisine', key: 'med', label_nl: 'Mediterraans', label_en: 'Mediterranean', display_order: 7 },
];
const browser = await chromium.launch();
for (const [w, h, tag] of [[1280, 900, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'phone']]) {
  let selected = ['c-it'];
  const patches = [];
  const detail = () => ({
    id: 'loc-1', name: 'Bistro Noor', category: 'Eat & Drink', description_nl: null, description_en: null, active: true, images: [], gifts: [],
    location: { address: 'Grote Markt 14', postcode: '2011 RD', city: 'Haarlem', coordinates: { lat: 52.38, lng: 4.63 }, updated_at: '2026-11-13T10:00:00Z' },
    geocoding_status: 'VALID', give_admin_notes: null, selectable_for_give: true, selectable_for_give_reasons: [], partner: null,
    find_here: { available: true, selected, options: OPTIONS },
  });
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
      if (p === '/api/admin/give/business/loc-1/find-here' && req.method() === 'PATCH') { const body = req.postDataJSON(); patches.push(body); selected = body.option_ids; return json(detail()); }
      if (p === '/api/admin/give/business/loc-1') return json(detail());
      if (p.startsWith('/api/admin/availability/')) return json({ state: 'live', consumer_state: 'live', reason: null, effect: null, history: [], outstanding: { unredeemed_instances: 0, unredeemed_value_cents: 0 } });
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await page.goto(`${ADMIN}/admin/give/business/loc-1`, { waitUntil: 'networkidle' });
  const ed = page.getByTestId('find-here-editor');
  await ed.waitFor({ timeout: 20000 }).catch(async () => { console.log('DEBUG', errs.slice(0, 3), (await page.locator('main').innerText().catch(() => '')).slice(0, 600)); });
  check(`${tag} editor shown with the saved choice`, (await page.getByTestId('find-here-item').allInnerTexts()).join('|').includes('Italiaans'));
  await page.getByTestId('find-here-add').selectOption('c-med');
  await page.getByTestId('find-here-add').selectOption('o-din');
  check(`${tag} max 3: add control disappears at three`, await page.getByTestId('find-here-add').count() === 0 && await page.getByTestId('find-here-item').count() === 3);
  await page.getByTestId('find-here-item').nth(2).getByLabel('Move up').click();
  const order = (await page.getByTestId('find-here-item').allInnerTexts()).map((s) => s.replace(/\s+/g, ' '));
  check(`${tag} reorder`, order[1].includes('Uit eten') && order[2].includes('Mediterraans'), order.join(' / '));
  await page.getByTestId('find-here-save').click();
  await page.getByText('Saved.').first().waitFor({ timeout: 5000 }).catch(() => {});
  check(`${tag} save sends the ordered ids`, JSON.stringify(patches.at(-1)) === JSON.stringify({ option_ids: ['c-it', 'o-din', 'c-med'] }), JSON.stringify(patches.at(-1)));
  await page.getByTestId('find-here-item').nth(0).getByLabel('Remove').click();
  check(`${tag} remove brings the add control back`, await page.getByTestId('find-here-add').count() === 1);
  check(`${tag} no horizontal scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await ed.screenshot({ path: `${SHOTS}/${tag}.png` }).catch(() => {});
  check(`${tag} no page errors`, errs.length === 0, errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
