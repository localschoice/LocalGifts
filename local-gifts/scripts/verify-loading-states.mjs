import { chromium } from 'playwright';
import { readFileSync } from 'fs';

if (!process.argv[2]) {
  console.error("Usage: node scripts/verify-loading-states.mjs '<fixtures JSON>'");
  process.exit(1);
}

const arg = process.argv[2];
const FIXTURES = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const BASE = 'http://localhost:3000';

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function signIn(page, email, password) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
}

async function main() {
  const browser = await chromium.launch();
  console.log('\n🧪 TASK 32 — Loading Skeletons Playwright verification\n');

  const context = await browser.newContext();
  const page = await context.newPage();
  
  await signIn(page, FIXTURES.email, FIXTURES.password);
  check('Sign-in succeeded', !page.url().includes('/sign-in'));

  // 1. Verify My Gifts loading state
  console.log('\n── My Gifts Skeleton ──');
  // Delay the gifts API by 1 second
  await page.route('**/api/lg/me/gifts*', async (route) => {
    await new Promise(r => setTimeout(r, 1000));
    await route.continue();
  });
  
  await page.goto(`${BASE}/my-gifts`);
  // Assert the pulse skeleton is visible
  let isSkeletonVisible = await page.locator('.animate-pulse').count() > 0;
  check('My Gifts skeleton is visible during API latency', isSkeletonVisible);
  // Wait for it to disappear
  await page.waitForSelector('.animate-pulse', { state: 'detached', timeout: 5000 });
  check('My Gifts skeleton disappears after load', true);
  
  // 2. Verify Given Gifts loading state
  console.log('\n── Given Gifts Skeleton ──');
  await page.route('**/api/lg/me/given*', async (route) => {
    await new Promise(r => setTimeout(r, 1000));
    await route.continue();
  });
  
  await page.goto(`${BASE}/given`);
  isSkeletonVisible = await page.locator('.animate-pulse').count() > 0;
  check('Given Gifts skeleton is visible during API latency', isSkeletonVisible);
  await page.waitForSelector('.animate-pulse', { state: 'detached', timeout: 5000 });
  
  // 3. Verify Favorites loading state — the real endpoint is `/api/likes`
  // (TASK 20/29, confirmed live in customerApi.ts:listLikes), not
  // `/api/lg/me/favorites` — that wrong pattern (found during TASK 32R's
  // audit) meant this delay never actually applied; the check below was
  // passing on React Query's natural async gap alone, not proving what it
  // claimed to prove. Fixed to the real endpoint so the artificial delay
  // genuinely forces the skeleton to be observable.
  console.log('\n── Favorites Skeleton ──');
  await page.route('**/api/likes*', async (route) => {
    await new Promise(r => setTimeout(r, 1000));
    await route.continue();
  });
  
  await page.goto(`${BASE}/favorites`);
  isSkeletonVisible = await page.locator('.animate-pulse').count() > 0;
  check('Favorites skeleton is visible during API latency', isSkeletonVisible);
  await page.waitForSelector('.animate-pulse', { state: 'detached', timeout: 5000 });

  // 4. Verify Profile Account Details loading state — its initial-load call
  // is `useMeQuery()` -> `GET /api/customer/me` (the LC-shared identity
  // read, customerApi.ts:105), NOT `/api/lg/me/profile` (that's only the
  // PATCH-update endpoint) — the same class of wrong-endpoint mistake found
  // and fixed above for Favorites.
  console.log('\n── Account Details Form Skeleton ──');
  await page.route('**/api/customer/me*', async (route) => {
    await new Promise(r => setTimeout(r, 1000));
    await route.continue();
  });
  
  await page.goto(`${BASE}/profile/details`);
  isSkeletonVisible = await page.locator('.animate-pulse').count() > 0;
  check('Account Details skeleton is visible during API latency', isSkeletonVisible);
  await page.waitForSelector('.animate-pulse', { state: 'detached', timeout: 5000 });

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
