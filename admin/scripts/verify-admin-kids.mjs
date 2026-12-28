// LocalGifts for Kids, Phase 0 (Admin): /lg-admin/kids. Global switch (turning on asks for confirmation), threshold save, per-region
// mode, and the review queue (suggested tab, approve needs a use, saved body, uncertain / reject). Real browser against the admin
// `next start` build; API mocked with state, nothing leaves localhost.
// Run: in admin `npx next start -p 3472`, then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-kids.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-kids-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };

const AREA = '11111111-1111-4111-8111-111111111111';
const GIFT = { id: '22222222-2222-4222-8222-222222222222', title_nl: 'Schilder je eigen mok', status: 'published', location: { name: 'Atelier Klein', city: { name: 'Haarlem' } } };

const browser = await chromium.launch();
for (const width of [1280, 390]) {
  const tag = `${width}px`;
  const st = { settings: { enabled: false, min_gifts: 15, min_businesses: 5 }, mode: 'auto', puts: [], patches: [], reviews: [], review: null };
  const regions = () => ({ settings: st.settings, regions: [{ id: AREA, name: 'Regio Haarlem', slug: 'haarlem-coast', is_active: true, kids_mode: st.mode, approved_gifts: st.review?.review_status === 'approved' ? 1 : 0, businesses: st.review?.review_status === 'approved' ? 1 : 0, threshold_met: false, live: st.settings.enabled && st.mode === 'on' }] });
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => { localStorage.setItem('admin_token', 'stub'); });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.origin === ADMIN) return route.continue();
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
    if (p === '/api/admin/kids/settings' && m === 'GET') return json(regions());
    if (p === '/api/admin/kids/settings' && m === 'PUT') {
      const b = req.postDataJSON(); st.puts.push(b);
      if ((b.enabled === true || b.public === true) && b.confirm !== true) return json({ error: 'confirmation_required' }, 400);
      st.settings = { ...st.settings, ...Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'confirm')) };
      return json({ settings: st.settings });
    }
    if (p === `/api/admin/kids/regions/${AREA}` && m === 'PATCH') { const b = req.postDataJSON(); st.patches.push(b); st.mode = b.kids_mode; return json({ area: { id: AREA, kids_mode: st.mode } }); }
    if (p === '/api/admin/kids/reviews') {
      const s = url.searchParams.get('status');
      const counts = { suggested: st.review ? 0 : 1, uncertain: st.review?.review_status === 'uncertain' ? 1 : 0, approved: st.review?.review_status === 'approved' ? 1 : 0, rejected: st.review?.review_status === 'rejected' ? 1 : 0 };
      const items = s === 'suggested' ? (st.review ? [] : [{ gift: GIFT, review: null }]) : (st.review?.review_status === s ? [{ gift: GIFT, review: st.review }] : []);
      return json({ items, counts });
    }
    if (p === `/api/admin/kids/reviews/${GIFT.id}` && m === 'PUT') { const b = req.postDataJSON(); st.reviews.push(b); st.review = { gift_id: GIFT.id, ...b }; return json({ review: st.review }); }
    return json({});
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${ADMIN}/lg-admin/kids`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('kids-switch').waitFor({ timeout: 30000 });
  check(`${tag}: state shows Off`, /off/i.test(await page.getByTestId('kids-state').textContent()));
  // Turning on needs a confirmation step.
  await page.getByTestId('kids-turn-on').click();
  check(`${tag}: no save before confirming`, st.puts.length === 0);
  await page.getByTestId('kids-confirm-on').click();
  await page.waitForFunction(() => /preview/i.test(document.querySelector('[data-testid="kids-state"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  check(`${tag}: confirm sends enabled + confirm`, st.puts.at(-1)?.enabled === true && st.puts.at(-1)?.confirm === true, JSON.stringify(st.puts));
  check(`${tag}: on = "Preview only" (not public, 28 Dec)`, /preview only/i.test(await page.getByTestId('kids-state').textContent()));
  // Preview accounts (28 Dec): saved as a list.
  await page.getByTestId('kids-preview-emails').fill('tester@example.nl\nowner@example.nl');
  await page.getByTestId('kids-save-preview').click();
  await page.waitForTimeout(500);
  check(`${tag}: preview accounts saved`, JSON.stringify(st.puts.at(-1)?.preview_emails) === JSON.stringify(['tester@example.nl', 'owner@example.nl']), JSON.stringify(st.puts.at(-1)));
  // Making Kids public needs its own confirmation; hiding again is one click.
  const before = st.puts.length;
  await page.getByTestId('kids-make-public').click();
  check(`${tag}: no public save before confirming`, st.puts.length === before);
  await page.getByTestId('kids-confirm-public').click();
  await page.waitForFunction(() => /public/i.test(document.querySelector('[data-testid="kids-state"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  check(`${tag}: public sends public + confirm`, st.puts.at(-1)?.public === true && st.puts.at(-1)?.confirm === true, JSON.stringify(st.puts.at(-1)));
  await page.getByTestId('kids-make-private').click();
  await page.waitForFunction(() => /preview only/i.test(document.querySelector('[data-testid="kids-state"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  check(`${tag}: hidden from the public again`, st.puts.at(-1)?.public === false);
  // Threshold.
  await page.getByTestId('kids-min-gifts').fill('10');
  await page.getByTestId('kids-min-businesses').fill('3');
  await page.getByTestId('kids-save-threshold').click();
  await page.waitForTimeout(500);
  check(`${tag}: threshold saved`, st.puts.at(-1)?.min_gifts === 10 && st.puts.at(-1)?.min_businesses === 3, JSON.stringify(st.puts.at(-1)));
  // Region mode.
  const sel = page.getByTestId('kids-region-haarlem-coast').locator('select');
  await sel.selectOption('on');
  await page.waitForTimeout(500);
  check(`${tag}: region mode patched`, st.patches.at(-1)?.kids_mode === 'on');
  await page.waitForFunction(() => /Live/.test(document.querySelector('[data-testid="kids-region-haarlem-coast"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  check(`${tag}: region shows Live`, (await page.getByTestId("kids-region-haarlem-coast").locator("td").nth(4).textContent()).trim() === "Live");
  // Review queue: suggested item, approve needs a use.
  await page.getByTestId('kids-tab-suggested').click();
  const item = page.getByTestId('kids-review-item').first();
  await item.waitFor({ timeout: 10000 });
  check(`${tag}: suggested Gift listed`, (await item.textContent()).includes('Schilder je eigen mok'));
  await item.getByTestId('kids-review-open').click();
  check(`${tag}: approve disabled without a use`, await page.getByTestId('kids-approve').isDisabled());
  await page.getByTestId('kids-child-use').check();
  check(`${tag}: approve enabled with child use`, await page.getByTestId('kids-approve').isEnabled());
  await page.screenshot({ path: `${SHOTS}/kids-admin-${width}.png`, fullPage: true });
  await page.getByTestId('kids-approve').click();
  await page.waitForTimeout(700);
  const sent = st.reviews.at(-1);
  check(`${tag}: approve body`, sent?.review_status === 'approved' && sent?.child_use_suitable === true && sent?.display_safe === false, JSON.stringify(sent));
  await page.getByTestId('kids-tab-approved').click();
  await page.getByTestId('kids-review-item').first().waitFor({ timeout: 10000 }).catch(() => {});
  check(`${tag}: approved tab lists the Gift`, (await page.getByTestId('kids-review-item').count()) === 1);
  // Reject from the approved tab.
  await page.getByTestId('kids-review-item').first().getByTestId('kids-review-open').click();
  await page.getByTestId('kids-reject').click();
  await page.waitForTimeout(700);
  check(`${tag}: reject sent`, st.reviews.at(-1)?.review_status === 'rejected');
  // Turn off (no confirmation needed).
  await page.getByTestId('kids-turn-off').click();
  await page.waitForTimeout(500);
  check(`${tag}: turn off sent`, st.puts.at(-1)?.enabled === false);
  check(`${tag}: no horizontal page scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  check(`${tag}: no page errors`, !errs.length, errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
