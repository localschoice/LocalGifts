// Review #8 - LG Card offline. Signed-in customer + guest + business, API and real browser.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001';
let pass = 0, fail = 0; const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + String(x).slice(0, 150) : ''}`); };
const email = `smoke.bug8.${Date.now()}@example.com`, pw = 'Bug8Customer!234';
const { data: u } = await db.auth.admin.createUser({ email, password: pw, email_confirm: true });
await db.from('profiles').upsert({ id: u.user.id, name: 'Bug8 Customer', email, locale: 'en' });
const browser = await chromium.launch();
try {
  const login = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) })).json();
  const H = { Authorization: `Bearer ${login.access_token}`, 'Content-Type': 'application/json' };
  for (const [m, p] of [['GET', '/api/lg/me/cards'], ['GET', '/api/lg/me/cards/abc'], ['POST', '/api/lg/cards/abc/claim'], ['GET', '/api/lg/cards/denominations'], ['POST', '/api/lg/cards/checkout/intent']]) {
    const r = await fetch(API + p, { method: m, headers: H, body: m === 'POST' ? '{}' : undefined });
    check(`API ${m} ${p} -> 404 (signed-in customer)`, r.status === 404, r.status);
  }
  const g = await fetch(`${API}/api/lg/gifts?limit=1`); check('API ordinary Gifts list still works', g.status === 200);
  const me = await fetch(`${API}/api/lg/me/gifts?tab=received`, { headers: H }); check('API My Gifts still works', me.status === 200, me.status);

  // guest browser: no routes, no entry points
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  for (const path of ['/cards', '/cards/reveal/abc', '/cards/thank-you', '/discover/cards', '/my-gifts/cards/abc']) {
    const r = await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForFunction(() => /could not be found|not found|404/i.test(document.body.innerText), null, { timeout: 45000 }).catch(() => {});
    const t = await page.locator('body').innerText();
    check(`Guest: ${path} behaves as not found`, r.status() === 404 || /could not be found|not found|404/i.test(t), `${r.status()} ${t.replace(/\n+/g, ' ').slice(0, 60)}`);
  }
  await page.goto(BASE + '/discover', { waitUntil: 'load', timeout: 180000 }); await page.waitForSelector('a[href^="/gift/"]', { timeout: 90000 }).catch(() => {}); await page.waitForTimeout(2000);
  let t = await page.locator('body').innerText();
  check('Discover: no "LG Card" tab', !/LG Card/i.test(t));
  check('Discover: no LG Card promo tile / "Gift Credit card" banner', !(await page.locator('a[href="/cards"]').count()));
  check('Discover: ordinary Gifts still listed', (await page.locator('a[href^="/gift/"]').count()) > 0);

  // signed-in customer: profile + my gifts
  await page.goto(BASE + '/sign-in', { waitUntil: 'load' }); await page.waitForTimeout(2500);
  await page.locator('#email').fill(email); await page.locator('#password').fill(pw);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((x) => !x.pathname.includes('/sign-in'), { timeout: 120000 });
  await page.goto(BASE + '/profile', { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(5000);
  t = await page.locator('body').innerText();
  check('Profile: no LocalGifts Card entry', !/LocalGifts Card|Buy a card/i.test(t) && (await page.locator('a[href="/cards"]').count()) === 0);
  await page.goto(BASE + '/my-gifts', { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(5000);
  t = await page.locator('body').innerText();
  check('My Gifts: loads normally (empty state), no card errors', /My Gifts|Received|No Gifts/i.test(t) && !/could not load/i.test(t));
  const req = []; page.on('request', (r) => { if (/\/me\/cards/.test(r.url())) req.push(r.url()); });
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(4000);
  check('My Gifts never even calls the cards endpoint', req.length === 0, req.join(','));

  // an ordinary gift is unaffected end to end up to checkout
  const gid = (await (await fetch(`${API}/api/lg/gifts?limit=1`)).json()).gifts?.[0]?.id;
  await page.goto(`${BASE}/gift/${gid}`, { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(5000);
  t = await page.locator('body').innerText();
  check('Ordinary Gift page still works with the Give / self-purchase buttons', /Give as a gift|Buy for myself|Give|myself/i.test(t) && !/couldn.t load/i.test(t));
} finally {
  await browser.close();
  await db.from('profiles').delete().eq('id', u.user.id); await db.auth.admin.deleteUser(u.user.id);
  console.log(`\n${pass} passed, ${fail} failed`);
}
