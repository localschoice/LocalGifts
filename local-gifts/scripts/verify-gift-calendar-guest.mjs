// W06 — Gift Calendar access for guests. Every API and Supabase call is mocked.
// Run with the app up: BASE=http://localhost:3311 node scripts/verify-gift-calendar-guest.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:3000';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '11111111-1111-1111-1111-111111111111', role: 'authenticated', exp: 4102444800 })}.sig`;
const session = {
  access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
  user: { id: '11111111-1111-1111-1111-111111111111', aud: 'authenticated', email: 'guest@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

let failures = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failures += 1; };

async function mock(page) {
  await page.route(/\/auth\/v1\/token/, (route) => {
    const body = route.request().postData() ?? '';
    return body.includes('wrong-password')
      ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
  });
  await page.route(/\/api\//, (route) => {
    const url = route.request().url();
    if (url.includes('/api/business/me')) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"not_business"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: url.includes('/cms') ? '{}' : '[]' });
  });
}

const browser = await chromium.launch();
for (const [label, viewport] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
  for (const [locale, hint] of [['nl', 'Log in om jouw Giftkalender te gebruiken.'], ['en', 'Log in to use your Gift Calendar.']]) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
    const page = await context.newPage();
    await mock(page);
    const tag = `[${label} ${locale}]`;

    await page.goto(`${BASE}/discover`, { waitUntil: 'domcontentloaded' });
    const icon = page.getByTestId('nav-calendar');
    await icon.waitFor({ timeout: 60000 });
    check(`${tag} guest sees the calendar icon`, await icon.isVisible());

    await icon.click();
    await page.waitForURL(/\/sign-in/, { timeout: 30000 });
    const shown = page.getByTestId('signin-calendar-hint');
    await shown.waitFor({ timeout: 30000 });
    check(`${tag} hint text is exact`, (await shown.innerText()).trim() === hint);

    await page.fill('#email', 'guest@example.com');
    await page.fill('#password', 'wrong-password');
    await page.click('button[type=submit]');
    await page.getByRole('alert').first().waitFor({ timeout: 15000 });
    check(`${tag} failed login keeps the hint`, await shown.isVisible());

    await page.fill('#password', 'right-password');
    await page.click('button[type=submit]');
    await page.waitForURL((u) => u.pathname === '/calendar', { timeout: 30000 }).catch(() => {});
    check(`${tag} successful login returns to the calendar`, new URL(page.url()).pathname === '/calendar');
    await context.close();

    const plain = await browser.newContext({ viewport });
    const other = await plain.newPage();
    await mock(other);
    await other.goto(`${BASE}/sign-in`, { waitUntil: 'domcontentloaded' });
    await other.locator('#email').waitFor({ timeout: 30000 });
    check(`${tag} ordinary login shows no hint`, (await other.getByTestId('signin-calendar-hint').count()) === 0);
    await other.goto(`${BASE}/sign-in?next=https://evil.example&from=calendar`, { waitUntil: 'domcontentloaded' });
    await other.locator('#email').waitFor({ timeout: 30000 });
    check(`${tag} crafted link shows no hint`, (await other.getByTestId('signin-calendar-hint').count()) === 0);
    await plain.close();
  }
}
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures ? 1 : 0);
