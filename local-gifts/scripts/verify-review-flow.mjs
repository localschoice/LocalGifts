/**
 * scripts/verify-review-flow.mjs — TASK 30 real end-to-end Playwright
 * verification (review form render, submit, read-only recap after
 * submission, >250-char client block + server backstop, 409 on a bypassed
 * second submission, invalid-token state, and Part E's My Gift Detail
 * "Leave a review" discoverability affordance).
 *
 * Fixtures come from the BACKEND setup script — see that script's own
 * header comment for why `grep -m1 '^{'` (not `tail -1`) matters here:
 *
 *   cd BACKEND && node scripts/setup-review-playwright-fixtures.js 2>/dev/null | grep -m1 '^{' > /tmp/review-fixtures.json
 *   cd local-gifts && node scripts/verify-review-flow.mjs /tmp/review-fixtures.json
 *
 * Requires: the project's own `playwright` devDependency, both dev servers
 * running (backend :3001, frontend :3000).
 */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';

const arg = process.argv[2] ?? '{}';
const FIXTURES = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));

const BASE = 'http://localhost:3000';
const API = 'http://localhost:3001';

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
  console.log('\n🧪 TASK 30 — Review form Playwright verification\n');

  // ── Part E first: reach the review form THROUGH the app, from My Gifts ──
  console.log('── Part E: "Leave a review" discoverability from My Gift Detail ──');
  const context1 = await browser.newContext();
  const page1 = await context1.newPage();
  await signIn(page1, FIXTURES.customer.email, FIXTURES.customer.password);
  check('Sign-in succeeded', !page1.url().includes('/sign-in'));

  await page1.goto(`${BASE}/my-gifts/${FIXTURES.instanceA.instanceId}`);
  await page1.waitForSelector('text=already been used', { timeout: 15000 });
  let body = await page1.evaluate(() => document.body.innerText);
  check('My Gift Detail (redeemed, unreviewed) shows "Leave a review"', /leave a review/i.test(body));

  await page1.getByRole('button', { name: /leave a review/i }).click();
  await page1.waitForURL((url) => url.pathname === `/gifts/review/${FIXTURES.instanceA.reviewToken}`, { timeout: 15000 });
  check('Tapping "Leave a review" reaches the exact correct review form', page1.url().endsWith(`/gifts/review/${FIXTURES.instanceA.reviewToken}`));

  // ── Part B: the form itself, including Part A's context fix ─────────────
  console.log('\n── Part B: the review form (+ Part A context fix) ──');
  await page1.waitForSelector('text=How was your experience', { timeout: 15000 });
  body = await page1.evaluate(() => document.body.innerText);
  check('Form shows the real gift title', body.includes('Dinner for Two'));
  check('Form shows a real "Used <date>" line (Part A fix)', /used \d{1,2} \w+ \d{4}/i.test(body), body.match(/used[^\n]*/i)?.[0]);
  check('Form has a real gift photo (Part A fix)', await page1.locator('img[alt*="Dinner for Two"]').count() === 1);
  check('Submit is disabled before rating/recommend are set', await page1.getByRole('button', { name: /submit review/i }).isDisabled());

  // Pick 4 stars, Yes, add a comment
  const stars = page1.locator('button[aria-label*="star"]');
  await stars.nth(3).click(); // 4th star = 4 stars
  body = await page1.evaluate(() => document.body.innerText);
  check('Selecting 4 stars shows "4 — Very good"', body.includes('4 — Very good'));

  await page1.getByRole('button', { name: /^yes$/i }).click();
  await page1.locator('#reviewComment').fill('Lovely dinner and friendly service.');

  check('Submit is enabled once rating + recommend are set', !(await page1.getByRole('button', { name: /submit review/i }).isDisabled()));

  await page1.getByRole('button', { name: /submit review/i }).click();
  await page1.waitForSelector('text=You already reviewed this Gift', { timeout: 15000 });
  check('After submit, the read-only recap renders automatically (no page reload needed)', true);
  body = await page1.evaluate(() => document.body.innerText);
  check('Recap shows the real submitted rating', body.includes('4 — Very good'));
  check('Recap shows "Yes" for would_recommend', /would recommend[\s\S]*yes/i.test(body));
  check('Recap shows the real submitted comment', body.includes('Lovely dinner and friendly service.'));

  // Verify the real server row, not just the UI's own optimistic re-render
  const dbCheck = await fetch(`${API}/api/lg/reviews/${FIXTURES.instanceA.reviewToken}`);
  const dbBody = await dbCheck.json();
  check('Real GET /api/lg/reviews confirms submitted_at is set server-side', !!dbBody.submitted_at);
  check('Real GET /api/lg/reviews confirms overall_rating=4', dbBody.overall_rating === 4);

  // ── Part C: reopening the same link shows read-only, not the form again ──
  console.log('\n── Part C: reopening after submission ──');
  await page1.reload();
  await page1.waitForSelector('text=You already reviewed this Gift', { timeout: 15000 });
  check('Reloading the same link still shows the read-only recap, not the form', await page1.locator('#reviewComment').count() === 0);

  // Part E, second half: My Gift Detail now shows "You reviewed this Gift"
  await page1.goto(`${BASE}/my-gifts/${FIXTURES.instanceA.instanceId}`);
  await page1.waitForSelector('text=already been used', { timeout: 15000 });
  body = await page1.evaluate(() => document.body.innerText);
  check('My Gift Detail now shows "You reviewed this Gift" (not "Leave a review")', /you reviewed this gift/i.test(body) && !/^leave a review/im.test(body));

  // ── A second submission attempt, bypassing the UI entirely, still 409s ──
  console.log('\n── REV-03 backstop: direct API bypass still rejected ──');
  const bypassRes = await fetch(`${API}/api/lg/reviews/${FIXTURES.instanceA.reviewToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ overall_rating: 1, would_recommend: false }),
  });
  check('Direct second submission attempt → 409', bypassRes.status === 409);

  // ── >250-char comment: blocked client-side, backstopped server-side ─────
  console.log('\n── Comment length: client block + server backstop (instanceB) ──');
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await page2.goto(`${BASE}/gifts/review/${FIXTURES.instanceB.reviewToken}`);
  await page2.waitForSelector('text=How was your experience', { timeout: 15000 });

  await page2.locator('button[aria-label*="star"]').nth(4).click(); // 5 stars
  await page2.getByRole('button', { name: /^yes$/i }).click();
  const longComment = 'x'.repeat(251);
  await page2.locator('#reviewComment').fill(longComment);
  check('251-char comment shows the over-limit counter/error', await page2.getByText('251/250').count() === 1);
  check('Submit is disabled with a >250-char comment', await page2.getByRole('button', { name: /submit review/i }).isDisabled());

  // Server backstop, bypassing the UI entirely
  const overLongRes = await fetch(`${API}/api/lg/reviews/${FIXTURES.instanceB.reviewToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ overall_rating: 5, would_recommend: true, comment: longComment }),
  });
  check('Server also rejects a >250-char comment if the client check is bypassed', overLongRes.status === 400);

  // ── Invalid/unknown token ─────────────────────────────────────────────
  console.log('\n── Part D: invalid token ──');
  const context3 = await browser.newContext();
  const page3 = await context3.newPage();
  await page3.goto(`${BASE}/gifts/review/this-token-does-not-exist-at-all`);
  await page3.waitForSelector("text=This review link isn't available", { timeout: 15000 });
  check('Invalid token shows the invalid-link state, not a crash/generic error', true);
  body = await page3.evaluate(() => document.body.innerText);
  check('Invalid-link state has no review form on it', !/how was your experience/i.test(body));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
