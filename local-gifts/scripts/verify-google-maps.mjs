// "Google Maps everywhere" (19 Nov 2026): real Google Maps loaded in the browser (our API is mocked in-browser, no backend needed).
//   - business sign-up address map: Google map loads, tap places the pin, dragging the pin moves it, a search pick recenters + pins
//   - Admin "correct address" picker: Google map, Google search pick, tap, save sends the coordinates
//   APP (default :3100) and ADMIN (default :3472) production builds.
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const ADMIN = process.env.ADMIN || 'http://localhost:3472';
const SHOTS = process.env.SHOTS || '/tmp/google-maps-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const GOOGLE = /(^|\.)(googleapis\.com|gstatic\.com|google\.com|ggpht\.com)$/;

const browser = await engine.launch();
async function context(width, { admin = false } = {}) {
  const ctx = await browser.newContext(ctxOptions(width, 900));
  const calls = [];
  await ctx.addInitScript((a) => { sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg_locale', 'nl'); if (a) { localStorage.setItem('admin_token', 'test-token'); localStorage.setItem('lg_admin_locale', 'en'); } }, admin);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      calls.push({ m: req.method(), p, q: Object.fromEntries(url.searchParams), body: req.postDataJSON?.() ?? null });
      if (p === '/api/geocode/search') return json([{ label: 'Grote Markt 14, Haarlem, Nederland', place_id: 'ChIJgroteMarkt00014', lat: null, lng: null, provider: 'google' }]);
      if (p.startsWith('/api/geocode/place/')) return json({ place_id: 'ChIJgroteMarkt00014', label: 'Grote Markt 14, 2011 RD Haarlem', lat: 52.3812, lng: 4.6362, is_business: false });
      if (p === '/api/geocode/reverse') return json({ label: `Punt ${Number(url.searchParams.get('lat')).toFixed(4)}`, lat: Number(url.searchParams.get('lat')), lng: Number(url.searchParams.get('lng')) });
      if (p === '/api/geocode/nearest-city') return json({ id: 'c1', name: 'Haarlem' });
      if (p === '/api/admin/me') return json({ id: 'a1', email: 'admin@test.invalid', role: 'admin', permissions: 'all' });
      if (p === '/api/admin/give/business/b1' || p === '/api/admin/give/business/b1/coordinates') return json(BIZ);
      if (p.startsWith('/api/admin/availability/')) return json({ state: 'live', consumer_state: 'live', reason: 'ok', history: [], outstanding: { scheduled_unsent: 0, unpaid_payout_cents: 0, unpaid_payout_instances: 0, unredeemed_instances: 0, unredeemed_value_cents: 0 } });
      if (p === '/api/business/me' || p === '/api/customer/me') return json({ error: 'x' }, 401);
      if (p.startsWith('/api/lg/cms')) return json({});
      return json([]);
    }
    const h = url.hostname;
    return h === 'localhost' || GOOGLE.test(h) ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, calls, errs };
}
const BIZ = {
  id: 'b1', name: 'Bistro Noor', active: true, category: 'Eat & Drink', contact: {}, description_en: null, description_nl: null, find_here: null, geocoding_status: 'VALID', gifts: [],
  give_admin_notes: null, google_place: null, images: [], location: { address: 'Grote Markt 14', city: 'Haarlem', postcode: '2011 RD', coordinates: { lat: 52.381, lng: 4.636 }, updated_at: null },
  opening_hours: null, partner: { onboarding_status: 'live' }, selectable_for_give: true, selectable_for_give_reasons: [], website: null, weekly_hours: null,
};
const mapReady = (page, id) => page.waitForFunction((t) => document.querySelector(`[data-testid=${t}]`)?.dataset.ready === 'true', id, { timeout: 20000 }).then(() => true).catch(() => false);
const markers = (page, id) => page.getByTestId(id).getAttribute('data-markers');

for (const width of (process.env.WIDTHS || '375,1280').split(',').map(Number)) {
  const tag = `${width}px`;
  // ── Business sign-up: Google map, tap, drag, search pick ──
  {
    const { ctx, page, calls, errs } = await context(width);
    await page.goto(`${APP}/sign-up`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Registreer je zaak/i }).first().click();
    const map = page.getByTestId('address-map');
    ok(await mapReady(page, 'address-map'), `${tag} sign-up: Google map loaded`);
    await map.evaluate((e) => e.scrollIntoView({ block: 'center' })); // not under the sticky step bar
    await page.waitForTimeout(1500);
    ok(await page.locator('[data-testid=address-map] .gm-style').count() >= 1, `${tag} sign-up: real Google Maps canvas`);
    ok(await page.locator('.leaflet-container').count() === 0, `${tag} sign-up: no OpenStreetMap/Leaflet left`);
    const box = await map.boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(800);
    ok(await markers(page, 'address-map') === '1', `${tag} sign-up: tap places the pin`);
    const rev1 = calls.filter((c) => c.p === '/api/geocode/reverse').at(-1);
    ok(rev1 && Math.abs(Number(rev1.q.lat) - 52.388) < 0.2, `${tag} sign-up: tap looks up the address at that point`);
    ok(calls.some((c) => c.p === '/api/geocode/nearest-city'), `${tag} sign-up: city filled`);
    // drag the pin: grab the pin image just above the tap point and move it
    const before = calls.filter((c) => c.p === '/api/geocode/reverse').length;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5 - 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 40, box.y + box.height * 0.5 + 10, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const rev2 = calls.filter((c) => c.p === '/api/geocode/reverse');
    ok(rev2.length > before && rev2.at(-1).q.lng !== rev1.q.lng, `${tag} sign-up: dragging the pin moves it (new point looked up)`);
    // search pick
    await page.getByTestId('address-search').fill('Grote Markt 14 Haarlem');
    const opt = page.getByRole('button', { name: /Grote Markt 14, Haarlem/ });
    await opt.waitFor({ timeout: 5000 }).catch(() => {});
    await opt.click().catch(() => {});
    await page.waitForTimeout(1200);
    ok(await page.getByTestId('address-search').inputValue() === 'Grote Markt 14, 2011 RD Haarlem', `${tag} sign-up: Google search pick fills the address`);
    ok(await markers(page, 'address-map') === '1', `${tag} sign-up: pin at the picked address`);
    const center = await page.evaluate(() => { const m = document.querySelector('[data-testid=address-map] .gm-style'); return !!m; });
    ok(center, `${tag} sign-up: map still rendered after the pick`);
    await map.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/signup-${width}.png` });
    ok(errs.length === 0, `${tag} sign-up: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  // ── Admin: correct address (re-geocode) picker ──
  {
    const { ctx, page, calls, errs } = await context(width, { admin: true });
    await page.goto(`${ADMIN}/lg-admin/give/business/b1`, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByRole('button', { name: /Correct address/ }).click();
    ok(await mapReady(page, 'regeocode-map'), `${tag} admin: Google map loaded`);
    await page.locator('[data-testid=regeocode-map] .gm-style').first().waitFor({ timeout: 10000 }).catch(() => {});
    ok(await page.locator('[data-testid=regeocode-map] .gm-style').count() >= 1, `${tag} admin: real Google Maps canvas`);
    ok(await markers(page, 'regeocode-map') === '1', `${tag} admin: current location pinned`);
    const box = page.locator('input[aria-busy]').first();
    await box.fill('Grote Markt 14 Haarlem');
    const opt = page.getByRole('button', { name: /Grote Markt 14, Haarlem/ }).last();
    await opt.waitFor({ timeout: 5000 }).catch(() => {});
    await opt.click().catch(() => {});
    await page.waitForTimeout(1000);
    ok(calls.some((c) => c.p.startsWith('/api/geocode/place/')), `${tag} admin: Google suggestion resolved to coordinates`);
    await page.getByTestId('regeocode-map').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(800);
    const mb = await page.getByTestId('regeocode-map').boundingBox();
    await page.mouse.click(mb.x + mb.width * 0.3, mb.y + mb.height * 0.3);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/admin-regeocode-${width}.png` });
    await page.getByRole('button', { name: /Save corrected location/ }).click();
    await page.waitForTimeout(800);
    const save = calls.find((c) => c.p.endsWith('/coordinates'));
    ok(save && typeof save.body?.lat === 'number' && save.body.lat !== 52.3812, `${tag} admin: tapped point saved (${JSON.stringify(save?.body)})`);
    ok(errs.length === 0, `${tag} admin: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
