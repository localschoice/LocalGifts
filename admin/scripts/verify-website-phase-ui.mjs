// W04 launch addendum: the Admin "Website phase" switch, on a production build at :3101 (`npx next start -p 3101`).
// Every /api call is answered by Playwright and every other host is aborted, so nothing reaches the live backend.
//
// Run: SHOTS=/some/dir node scripts/verify-website-phase-ui.mjs
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../local-gifts/package.json', import.meta.url));
const { chromium } = require('playwright');

const APP = 'http://localhost:3101';
const SHOTS = process.env.SHOTS || '/tmp/w04-shots';
mkdirSync(SHOTS, { recursive: true });

let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const state = { phase: 'PRE_LAUNCH', updated_at: null, updated_by: null, puts: [], failPut: false };
const browser = await chromium.launch();

async function open(path, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  await ctx.addInitScript(() => localStorage.setItem('admin_token', 'test-token'));
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/')) {
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'Access-Control-Allow-Origin': APP, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
      if (req.method() === 'OPTIONS') return json({});
      if (url.pathname === '/api/admin/me') return json({ id: 'a1', email: 'admin@test.local', role: 'admin', scope: 'all' });
      if (url.pathname === '/api/admin/website-phase' && req.method() === 'GET') return json({ phase: state.phase, updated_at: state.updated_at, updated_by: state.updated_by });
      if (url.pathname === '/api/admin/website-phase' && req.method() === 'PUT') {
        const body = req.postDataJSON();
        state.puts.push(body);
        if (state.failPut) return json({ error: 'boom' }, 500);
        Object.assign(state, { phase: body.phase, updated_at: '2026-11-05T12:00:00Z', updated_by: 'admin@test.local' });
        return json({ phase: state.phase, updated_at: state.updated_at, updated_by: state.updated_by });
      }
      return json({ data: [], rows: [], count: 0 });
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(`${APP}${path}`, { waitUntil: 'load' });
  return page;
}

for (const path of ['/lg-admin/website-phase', '/admin/website-phase']) {
  state.phase = 'PRE_LAUNCH';
  state.puts = [];
  const page = await open(path);
  const current = page.locator('[data-testid=website-phase-current]');
  await current.waitFor();
  ok(await current.innerText() === 'Pre-launch', `${path}: defaults to Pre-launch`);
  ok(await page.getByRole('link', { name: 'Website phase' }).count() >= 1, `${path}: listed in the sidebar`);
  await page.screenshot({ path: `${SHOTS}/admin-phase-pre${path.startsWith('/lg') ? '-lg' : ''}.png` });

  await page.locator('[data-testid=website-phase-switch]').click();
  const confirm = page.locator('[data-testid=website-phase-confirm]');
  await confirm.waitFor();
  ok(await confirm.isDisabled(), `${path}: going live is blocked until the owner approval is ticked`);
  await page.screenshot({ path: `${SHOTS}/admin-phase-dialog${path.startsWith('/lg') ? '-lg' : ''}.png` });
  await page.locator('[data-testid=website-phase-approval]').click();
  ok(await confirm.isEnabled(), `${path}: approval enables the switch`);

  state.failPut = true;
  await confirm.click();
  await page.getByRole('dialog').getByRole('alert').waitFor();
  ok(await current.innerText() === 'Pre-launch', `${path}: a failed switch leaves the shown phase alone and says so`);
  state.failPut = false;

  await confirm.click();
  await page.locator('[data-testid=website-phase-changed]').waitFor();
  ok(await current.innerText() === 'Live', `${path}: shows Live after switching`);
  const sent = state.puts.at(-1);
  ok(sent.phase === 'LIVE' && sent.confirm === 'LIVE' && sent.owner_approved === true, `${path}: sends phase, confirm and owner approval`);
  ok((await page.locator('[data-testid=website-phase-card]').innerText()).includes('admin@test.local'), `${path}: shows who changed it`);
  await page.screenshot({ path: `${SHOTS}/admin-phase-live${path.startsWith('/lg') ? '-lg' : ''}.png` });

  await page.locator('[data-testid=website-phase-switch]').click();
  await confirm.waitFor();
  ok(await page.locator('[data-testid=website-phase-approval]').count() === 0, `${path}: going back needs no owner approval`);
  await confirm.click();
  await page.locator('[data-testid=website-phase-changed]').waitFor();
  ok(await current.innerText() === 'Pre-launch', `${path}: can switch back`);
  await page.context().close();
}

const mobile = await open('/lg-admin/website-phase', 390);
await mobile.locator('[data-testid=website-phase-current]').waitFor();
ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mobile: no horizontal scroll');
await mobile.screenshot({ path: `${SHOTS}/admin-phase-mobile.png` });

const contact = await open('/lg-admin/contact');
await contact.getByRole('heading', { name: 'Contact Messages' }).waitFor();
ok(true, '/lg-admin/contact renders the contact inbox');

console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
