// Review #7 — real-browser reset flow. Usage: node scripts/verify-bug7-reset-browser.mjs <email>
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
const email = process.argv[2];
const BASE = 'http://localhost:3000';
const mint = () => execSync(`node scripts/bug7-fixture.js mint ${email}`, { cwd: '../BACKEND' }).toString().trim().split('\n').pop();
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' — ' + x : ''}`); };

const browser = await chromium.launch();
async function fresh(locale) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale });
  const page = await ctx.newPage();
  const reqs = [];
  page.on('request', (r) => { if (r.url().includes('/api/auth/reset-password')) reqs.push(r.method()); });
  return { ctx, page, reqs };
}
async function fill(page, pw) {
  await page.fill('#password', pw); await page.fill('#confirmPassword', pw);
  await page.click('button[type=submit]');
}

// 1. valid link: loading (and reloading = scanner pre-fetch) must NOT burn the token
let t = mint();
let { ctx, page, reqs } = await fresh('en-US');
await page.goto(`${BASE}/reset-password?token_hash=${t}&type=recovery&locale=en`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' }); await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#password', { timeout: 15000 });
check('form shows after 3 page loads (token not consumed by GET)', true);
check('no reset API call fired on load', reqs.length === 0);
await fill(page, 'BrowserNew!123');
try { await page.waitForSelector('text=Password updated', { timeout: 15000 }); check('success screen', true); } catch { check('success screen', false, await page.innerText('body')); }
await ctx.close();

// 2. same (used) link again → form shows, submit → expired message + request-new link
({ ctx, page } = await fresh('en-US'));
await page.goto(`${BASE}/reset-password?token_hash=${t}&type=recovery`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#password');
await fill(page, 'BrowserNew2!123');
const alertEl = page.locator('p[role=alert]');
await alertEl.waitFor({ timeout: 15000 });
const msg = await alertEl.innerText();
check('used link → "expired" alert w/ request-new link', /expired/i.test(msg) && (await page.locator('p[role=alert] a[href="/forgot-password"]').count()) === 1, msg);
await ctx.close();

// 3. NL locale expired message
t = mint();
({ ctx, page } = await fresh('nl-NL'));
await page.goto(`${BASE}/reset-password?token_hash=${t}&type=recovery&locale=nl`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#password');
console.log('INFO  NL heading:', await page.innerText('h1'));
await ctx.close();

// 4. malformed link
({ ctx, page } = await fresh('en-US'));
await page.goto(`${BASE}/reset-password`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
check('no token → "isn\'t valid" + request-new CTA', /isn.t valid/i.test(await page.innerText('h1')) && (await page.locator('a[href="/forgot-password"]').count()) === 1);
await ctx.close();

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
