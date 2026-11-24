// Review #21 — real browser: the reveal link in a SENDER's session vs the RECIPIENT's.
// Self-contained: seeds throwaway accounts/gift via the backend's supabaseAdmin, cleans up after.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const BE = path.resolve('../BACKEND');
const seed = execFileSync('node', ['scripts/_bug21-browser-fixture.js', 'create'], { cwd: BE }).toString().trim().split('\n').pop();
const fx = JSON.parse(seed);
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' — ' + x : ''}`); };

const browser = await chromium.launch();
async function open(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(fx.password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
  await page.goto(`${BASE}/gifts/reveal/${fx.token}/gift`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  return { ctx, page, text: await page.locator('body').innerText() };
}
try {
  const s = await open(fx.sender);
  check('Sender session: sees "You sent this Gift" notice', /You sent this Gift|Jij hebt dit cadeau verstuurd/i.test(s.text));
  check('Sender session: secret code is NOT on the page', !s.text.includes(fx.code));
  check('Sender session: no QR image rendered', (await s.page.locator('img[alt="Redemption QR code"]').count()) === 0);
  await s.page.screenshot({ path: 'scripts/_bug21_sender.png', fullPage: true });
  await s.ctx.close();

  const r = await open(fx.recipient);
  check('Recipient session: secret code visible', r.text.includes(fx.code));
  check('Recipient session: QR rendered', (await r.page.locator('img[alt="Redemption QR code"]').count()) === 1);
  check('Recipient session: no sender notice', !/You sent this Gift|Jij hebt dit cadeau verstuurd/i.test(r.text));
  await r.ctx.close();
} finally {
  await browser.close();
  execFileSync('node', ['scripts/_bug21-browser-fixture.js', 'cleanup', fx.ids.join(',')], { cwd: BE });
  console.log(`\n${pass} passed, ${fail} failed`);
}
