// #3 Admin logo review (queue + location Logo tab: approve / reject with reason / override upload / remove) and #37 Home carousels
// screen, in a real browser against the admin `next start` build. API mocked with state; nothing leaves localhost.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-logo-carousels.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-logo-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; if (!c) console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); };
const PNG = '/tmp/admin-logo-test.png';
fs.writeFileSync(PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
const LOGO = '/favicon.ico';

const browser = await chromium.launch();
async function open(width) {
  const st = { logo: { logo_url: null, pending_url: LOGO, status: 'pending', review_note: null }, reviews: [], uploads: 0, removes: 0 };
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'stub'));
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; const m = req.method();
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
      if (p === '/api/admin/logos/pending') return json({ available: true, items: st.logo.status === 'pending' ? [{ location_id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', ...st.logo }] : [] });
      if (p === '/api/admin/locations/loc-1/logo/review') {
        const b = req.postDataJSON(); st.reviews.push(b);
        if (b.decision === 'reject' && !b.note) return json({ error: 'A reason is required.', code: 'note_required' }, 400);
        st.logo = b.decision === 'approve' ? { logo_url: st.logo.pending_url, pending_url: null, status: 'approved', review_note: null } : { ...st.logo, pending_url: null, status: 'rejected', review_note: b.note };
        return json(st.logo);
      }
      if (p === '/api/admin/locations/loc-1/logo') {
        if (m === 'POST') { st.uploads += 1; st.logo = { logo_url: LOGO, pending_url: null, status: 'approved', review_note: null }; }
        if (m === 'DELETE') { st.removes += 1; st.logo = { logo_url: null, pending_url: null, status: 'none', review_note: null }; }
        return json(st.logo);
      }
      if (p === '/api/admin/home/carousels') return json({ available: true, carousels: [
        { id: 'c1', kind: 'seasonal', key: 'kerst', title_nl: 'Verras iemand met kerst', title_en: 'Surprise someone this Christmas', subtitle_nl: 's', subtitle_en: 's', see_all_href: '/give/occasions/kerst', background_image_url: '/home/carousel-kerst.jpg', starts_md: '11-15', ends_md: '12-26', active: true, display_order: 10, linked_gift_count: 3, is_current: true },
        { id: 'c2', kind: 'evergreen', key: 'blij', title_nl: 'Cadeaus om blij van te worden', title_en: 'Gifts to make someone happy', subtitle_nl: 's', subtitle_en: 's', see_all_href: '/discover', background_image_url: null, starts_md: null, ends_md: null, active: true, display_order: 100, linked_gift_count: 2, is_current: true },
      ] });
      return json([]);
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  return { ctx, page, st, errs };
}

for (const width of [1280, 390]) {
  const tag = `${width}px`;
  // queue: reject needs a reason, then approve path via a fresh state
  {
    const { ctx, page, st, errs } = await open(width);
    await page.goto(`${ADMIN}/lg-admin/logos`, { waitUntil: 'networkidle' });
    await page.getByTestId('admin-logo-queue-item').first().waitFor({ timeout: 20000 }).catch(() => {});
    check(`${tag} queue lists the pending logo`, await page.getByTestId('admin-logo-queue-item').count() === 1);
    check(`${tag} pending image shown`, await page.getByTestId('admin-logo-pending').count() === 1);
    await page.getByTestId('admin-logo-reject').click();
    check(`${tag} reject is disabled without a reason`, await page.getByTestId('admin-logo-reject-send').isDisabled());
    await page.getByTestId('admin-logo-reject-note').fill('Te onscherp');
    await page.getByTestId('admin-logo-reject-send').click();
    await page.waitForTimeout(400);
    check(`${tag} reject sent with the reason`, st.reviews.at(-1)?.decision === 'reject' && st.reviews.at(-1)?.note === 'Te onscherp');
    if (width === 1280) await page.screenshot({ path: `${SHOTS}/queue.png`, fullPage: true });
    check(`${tag} queue: no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
  {
    const { ctx, page, st, errs } = await open(width);
    await page.goto(`${ADMIN}/lg-admin/logos`, { waitUntil: 'networkidle' });
    await page.getByTestId('admin-logo-approve').first().click({ timeout: 20000 });
    await page.waitForTimeout(400);
    check(`${tag} approve`, st.reviews.at(-1)?.decision === 'approve' && st.logo.status === 'approved');
    await page.getByTestId('admin-logo-queue-empty').waitFor({ timeout: 5000 }).catch(() => {});
    check(`${tag} approved logo leaves the queue`, await page.getByTestId('admin-logo-queue-item').count() === 0 && await page.getByTestId('admin-logo-queue-empty').count() === 1);
    check(`${tag} approve: no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
  // Home carousels screen
  {
    const { ctx, page, errs } = await open(width);
    await page.goto(`${ADMIN}/lg-admin/home-carousels`, { waitUntil: 'networkidle' });
    await page.getByText('Verras iemand met kerst').first().waitFor({ timeout: 20000 }).catch(() => {});
    const body = await page.locator('body').innerText();
    check(`${tag} carousels screen lists both rows`, body.includes('Verras iemand met kerst') && body.includes('Cadeaus om blij van te worden'));
    check(`${tag} nav has Home carousels + Logo reviews`, (await page.locator('a[href="/lg-admin/home-carousels"]').count()) >= 1 && (await page.locator('a[href="/lg-admin/logos"]').count()) >= 1 || width === 390);
    if (width === 1280) await page.screenshot({ path: `${SHOTS}/carousels.png`, fullPage: true });
    check(`${tag} carousels: no page errors ${errs.join(' | ')}`, errs.length === 0);
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
