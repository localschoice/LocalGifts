// Client 14 Dec 2026: "Adres corrigeren" in Admin Business Detail saves the address text with the new point, and the page then shows the
// new address. Real browser against the admin `next start` build; API mocked with state, nothing leaves localhost.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-address-14dec.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-address-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };

const browser = await chromium.launch();
for (const [width, locale] of [[1280, 'nl'], [390, 'en']]) {
  const st = { address: 'De Broodzaak, 612, Johan Cruijff Boulevard, Zuidoost, Amsterdam, 1101 DS, Nederland', postcode: null, city: 'Amsterdam', coordinates: { lat: 52.3051, lng: 5.23635 }, patches: [] };
  const business = () => ({
    id: 'loc-1', name: 'O la la chocola', active: true, category: 'Shops', website: null, contact: {}, description_nl: null, description_en: null, opening_hours: null, weekly_hours: null, images: [],
    partner: { id: 'p-1', name: 'O la la chocola', onboarding_status: 'live', status: 'active' },
    location: { address: st.address, postcode: st.postcode, city: st.city, coordinates: st.coordinates, updated_at: '2026-12-14T10:00:00Z' },
    geocoding_status: 'VALID', give_admin_notes: null, selectable_for_give: true, selectable_for_give_reasons: [], business_preferences: null, gifts: [],
    find_here: { available: false, selected: [], options: [] },
    google_place: { available: false, configured: false, place_id: null, rating: null, links: null },
  });
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((loc) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', loc); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.origin === ADMIN) return route.continue();
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/give/business/loc-1' && m === 'GET') return json(business());
    if (p === '/api/admin/availability/location/loc-1') return json({ state: 'live', consumer_state: 'live', reason: null, history: [], outstanding: { unredeemed_instances: 0, unredeemed_value_cents: 0, scheduled_unsent: 0, unpaid_payout_instances: 0, unpaid_payout_cents: 0 } });
    if (p === '/api/admin/locations/loc-1/logo') return json({ logo: null });
    if (p === '/api/geocode/search') return json([{ label: 'Zijlstraat 12, 2011 TN Haarlem', lat: 52.3812, lng: 4.6334 }]);
    if (p === '/api/admin/give/business/loc-1/coordinates' && m === 'PATCH') {
      const b = req.postDataJSON(); st.patches.push(b);
      st.coordinates = { lat: b.lat, lng: b.lng }; st.address = 'Zijlstraat 12, 2011 TN Haarlem'; st.postcode = '2011 TN'; st.city = 'Haarlem';
      return json(business()); // the real endpoint answers with the full Business Detail
    }
    return json({});
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const tag = `${locale} ${width}px`;
  await page.goto(`${ADMIN}/admin/give/business/loc-1`, { waitUntil: 'networkidle' });
  await page.getByText('O la la chocola').first().waitFor({ timeout: 30000 });
  check(`${tag} old address shown`, (await page.locator('body').innerText()).includes('Johan Cruijff Boulevard'));
  await page.getByRole('button', { name: /Adres corrigeren|Correct address/ }).click();
  const input = page.getByRole('textbox', { name: /corrected address|gecorrigeerd adres|Search for a corrected address/i }).first();
  await input.fill('Zijlstraat 12 Haarlem');
  await page.getByRole('button', { name: 'Zijlstraat 12, 2011 TN Haarlem' }).click({ timeout: 10000 });
  await page.getByRole('button', { name: /Save corrected location|Gecorrigeerde locatie opslaan|opslaan/i }).last().click();
  await page.waitForTimeout(1500);
  const sent = st.patches[0];
  check(`${tag} save sends the point and the address text`, !!sent && sent.lat === 52.3812 && sent.lng === 4.6334 && sent.address_label === 'Zijlstraat 12, 2011 TN Haarlem', JSON.stringify(sent));
  const body = await page.locator('body').innerText();
  check(`${tag} page now shows the new address, postcode and city`, body.includes('Zijlstraat 12, 2011 TN Haarlem') && body.includes('2011 TN') && !body.includes('Johan Cruijff Boulevard'));
  check(`${tag} picker closed after saving`, await page.getByRole('button', { name: /Adres corrigeren|Correct address/ }).count() === 1);
  check(`${tag} no page errors`, errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.screenshot({ path: `${SHOTS}/${locale}-${width}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
