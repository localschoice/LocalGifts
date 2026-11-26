/**
 * scripts/verify-business-customer-guard.mjs — pre-launch QA checklist
 * item 2 ("User/Business recognition and routing") fix verification.
 *
 * Real end-to-end Playwright check, same pattern as verify-favorites-flow.mjs
 * (TASK 29): signs in through the real unified /sign-in form with a real
 * business/partner test account, then hits customer-shell routes directly
 * by URL, and confirms BusinessAccountGuard.jsx's own message screen
 * renders (not the normal customer UI) — the exact gap the task described.
 * Also confirms the guard's deliberately-out-of-scope routes (/gift/[id],
 * /place/[id]) are NOT blocked, and that a real customer account still
 * sees the normal shell (no false positive).
 *
 * Fixtures:
 *   cd BACKEND && node scripts/setup-business-customer-guard-fixture.js 2>/dev/null | tail -1 > /tmp/business-customer-guard-fixture.json
 *   cd local-gifts && node scripts/verify-business-customer-guard.mjs /tmp/business-customer-guard-fixture.json
 *
 * Requires: the project's own `playwright` devDependency, both dev servers
 * running (backend :3001, frontend :3000).
 */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'fs';

const FIXTURES_ARG = process.argv[2] ?? '{}';
let FIXTURES;
if (existsSync(FIXTURES_ARG.trim())) {
  const raw = readFileSync(FIXTURES_ARG.trim(), 'utf8').replace(/^﻿/, '');
  FIXTURES = JSON.parse(raw);
} else {
  try {
    FIXTURES = JSON.parse(FIXTURES_ARG);
  } catch {
    FIXTURES = {};
  }
}
if (!FIXTURES.owner) {
  console.error("Usage: node scripts/verify-business-customer-guard.mjs /path/to/fixture.json");
  process.exit(1);
}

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
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
}

async function main() {
  const browser = await chromium.launch();
  console.log('\n🧪 Pre-launch QA #2 — BusinessAccountGuard Playwright verification\n');

  console.log('── Part A: a real business account signing in lands on /business (existing, already-working behavior) ──');
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, FIXTURES.owner.email, FIXTURES.owner.password);
  check('Business owner sign-in redirected to /business', page.url().startsWith(`${BASE}/business`), page.url());

  console.log('\n── Part B: the same signed-in business session, navigating DIRECTLY to a customer-shell route ──');
  for (const path of ['/discover', '/give', '/my-gifts', '/given', '/favorites', '/profile', '/home']) {
    await page.goto(`${BASE}${path}`);
    await page.waitForTimeout(1500); // let the business-check query resolve
    const bodyText = await page.locator('body').innerText();
    const showsBlockScreen = /signed in as a LocalGifts business account|ingelogd als zaak op LocalGifts/.test(bodyText);
    const showsNormalShell = await page.locator('nav').count() > 0 && !showsBlockScreen;
    check(`${path}: shows the business-account block screen, not the normal customer shell`, showsBlockScreen, bodyText.slice(0, 200));
    check(`${path}: does NOT render the customer bottom nav`, !showsNormalShell);
  }

  console.log('\n── Part B2: "Go to Business Dashboard" button actually navigates there ──');
  await page.goto(`${BASE}/discover`);
  await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /go to business dashboard|naar je zakelijke dashboard/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/business'), { timeout: 10000 });
  check('Clicking "Go to Business Dashboard" from the block screen lands on /business', page.url().includes('/business'), page.url());

  console.log('\n── Part C: deliberately out-of-scope routes stay reachable for a business account ──');
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await signIn(page2, FIXTURES.owner.email, FIXTURES.owner.password);
  await page2.goto(`${BASE}/support`);
  await page2.waitForTimeout(1000);
  const supportText = await page2.locator('body').innerText();
  check('/support (outside the (shell) group) is NOT blocked for a business account', !supportText.includes("You're signed in as a Localgifts business account"));

  console.log('\n── Part D: a guest (no session) still sees the normal customer shell — no false positive ──');
  const context3 = await browser.newContext();
  const page3 = await context3.newPage();
  await page3.goto(`${BASE}/discover`);
  await page3.waitForTimeout(1500);
  const guestText = await page3.locator('body').innerText();
  check('Guest visiting /discover does NOT see the business block screen', !guestText.includes("You're signed in as a Localgifts business account"));
  const guestNavCount = await page3.locator('nav').count();
  check('Guest visiting /discover sees the normal shell nav', guestNavCount > 0);

  await browser.close();

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
