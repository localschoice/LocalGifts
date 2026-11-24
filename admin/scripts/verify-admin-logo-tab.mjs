// #3 Admin location page -> Logo tab: Admin override upload (live immediately, clears a pending upload), remove, approve from the tab.
// Real admin `next start` build, API mocked with state.   Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-logo-tab.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-logo-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else { fail += 1; console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); } };
const PNG = '/tmp/admin-logo-test.png';
fs.writeFileSync(PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
const LOC = { id: 'loc-1', name: 'Bistro Noor', slug: 'bistro-noor', active: true, address: 'Schoterweg 30, Haarlem', images: [], menu: {}, product: 'lg' };

const GIVE_BIZ = { id: 'loc-1', name: 'Bistro Noor', active: true, category: 'Eat & Drink', description_nl: 'x', description_en: 'x', website: null, contact: {}, images: [], opening_hours: {}, weekly_hours: null, partner: { onboarding_status: 'live' }, location: { address: 'Schoterweg 30', postcode: '2021 HM', city: 'Haarlem', coordinates: { lat: 52.39, lng: 4.63 }, updated_at: '2026-11-20T10:00:00Z' }, geocoding_status: 'VALID', selectable_for_give: true, selectable_for_give_reasons: [], business_preferences: null, gifts: [], give_admin_notes: '', find_here: { available: true, selected: [], options: [] }, google_place: { configured: false, available: true, place_id: null, rating: null } };
const browser = await chromium.launch();
// both places Admin reaches a business: the LocalGifts business view (?product=lg, Logo section) and the location page's Logo tab
for (const [width, route] of [[1280, 'lg'], [390, 'lg'], [1280, 'tab']]) {
  const tag = `${width}px ${route}`;
  const st = { logo: { logo_url: null, pending_url: '/favicon.ico', status: 'pending', review_note: null }, uploads: 0, removes: 0, reviews: [] };
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/locations') return json([LOC]);
    if (p === '/api/admin/give/business/loc-1') return json(GIVE_BIZ);
    if (p === '/api/admin/availability/location/loc-1') return json({ state: 'live', consumer_state: 'live', reason: '', effect: null, history: [], outstanding: { unredeemed_instances: 0, outstanding_balance_cents: 0, open_delivery_requests: 0 } });
    if (p === '/api/admin/locations/loc-1') return json(LOC);
    if (p === '/api/admin/locations/loc-1/logo/review') { const b = req.postDataJSON(); st.reviews.push(b); st.logo = { logo_url: st.logo.pending_url, pending_url: null, status: 'approved', review_note: null }; return json(st.logo); }
    if (p === '/api/admin/locations/loc-1/logo') {
      if (m === 'POST') { st.uploads += 1; st.logo = { logo_url: '/favicon.ico', pending_url: null, status: 'approved', review_note: null }; }
      if (m === 'DELETE') { st.removes += 1; st.logo = { logo_url: null, pending_url: null, status: 'none', review_note: null }; }
      return json(st.logo);
    }
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(`${ADMIN}/lg-admin/locations/loc-1${route === 'lg' ? '?product=lg' : '?tab=logo'}`, { waitUntil: 'networkidle' });
  const panel = page.getByTestId('admin-logo-panel');
  await panel.waitFor({ timeout: 20000 }).catch(() => {});
  check(`${tag} Logo tab shows the panel`, await panel.count() === 1);
  check(`${tag} pending upload + approve/reject shown`, await page.getByTestId('admin-logo-pending').count() === 1 && await page.getByTestId('admin-logo-approve').count() === 1);
  await page.getByTestId('admin-logo-upload').setInputFiles(PNG);
  await page.waitForFunction(() => document.querySelector('[data-testid=admin-logo-panel]')?.dataset.status === 'approved', null, { timeout: 8000 }).catch(() => {});
  check(`${tag} override upload goes live, pending cleared`, st.uploads === 1 && await panel.getAttribute('data-status') === 'approved' && await page.getByTestId('admin-logo-live').count() === 1 && await page.getByTestId('admin-logo-pending').count() === 0);
  if (width === 1280) await page.screenshot({ path: `${SHOTS}/logo-${route}.png`, fullPage: true });
  await page.getByTestId('admin-logo-remove').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=admin-logo-panel]')?.dataset.status === 'none', null, { timeout: 8000 }).catch(() => {});
  check(`${tag} remove`, st.removes === 1 && await page.getByTestId('admin-logo-live').count() === 0);
  check(`${tag} no page errors ${errs.slice(0, 2).join(' | ')}`, errs.length === 0);
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
