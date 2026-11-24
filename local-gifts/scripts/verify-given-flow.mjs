/**
 * scripts/verify-given-flow.mjs — TASK 28 real end-to-end verification
 * (Given list/detail, Resend, Correct-via-Delivery-Failed, Reschedule,
 * Cancel), same Playwright-driven pattern TASK 26/27's own scripts
 * established.
 *
 * Fixtures come from a BACKEND-side script (needs supabaseAdmin):
 *
 *   cd BACKEND && node scripts/setup-given-playwright-fixtures.js > /tmp/fixtures.json
 *   cd local-gifts && node scripts/verify-given-flow.mjs "$(cat /tmp/fixtures.json)"
 *
 * Requires: the project's own `playwright` devDependency (run from
 * local-gifts/, not ad hoc), both dev servers running (backend :3001,
 * frontend :3000).
 */
import { chromium } from 'playwright';

const FIXTURES = JSON.parse(process.argv[2] ?? '{}');
if (!FIXTURES.ids) {
  console.error('Usage: node scripts/verify-given-flow.mjs \'<fixtures JSON from setup-given-playwright-fixtures.js>\'');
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
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log('\n🧪 TASK 28 — Given / Resend / Correct / Reschedule / Cancel Playwright verification\n');

  await signIn(page, FIXTURES.owner.email, FIXTURES.owner.password);
  check('sign-in redirected away from /sign-in', !page.url().includes('/sign-in'));

  // ── Given (All) list ─────────────────────────────────────────────────
  await page.goto(`${BASE}/given`);
  await page.waitForSelector('text=Dinner for Two', { timeout: 15000 });
  let body = await page.evaluate(() => document.body.innerText);
  check('Given All shows the Sent instance', body.includes('Sent'));
  check('Given All shows the Scheduled instance', body.includes('Scheduled'));
  check('Given All shows the Delivery issue instance', /Delivery issue/i.test(body));

  // ── Given (Scheduled) sub-tab ────────────────────────────────────────
  await page.goto(`${BASE}/given/scheduled`);
  await page.waitForSelector('text=Dinner for Two', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Given Scheduled tab shows exactly the scheduled instance', body.includes('Scheduled') && !/Delivery issue/i.test(body));

  // ── Sent detail → Resend ─────────────────────────────────────────────
  await page.goto(`${BASE}/given/${FIXTURES.ids.sentInstance}`);
  await page.waitForSelector('text=Given Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Sent detail shows recipient email', /@resend\.dev/.test(body));
  check('Sent detail shows personal message', body.includes('Enjoy a wonderful evening'));
  check('Sent detail shows Resend button', /resend gift email/i.test(body));

  await page.getByRole('button', { name: /resend gift email/i }).click();
  await page.waitForURL(/\/given\/.+\/resend$/, { timeout: 15000 });
  await page.waitForSelector('text=Resend this Gift?', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Resend sheet shows the recipient', body.includes('[SMOKE TEST] Recipient'));
  check('Resend sheet shows "no new Gift is created" copy', /no new gift is created/i.test(body));

  await page.getByRole('button', { name: /^resend gift$/i }).click();
  await page.waitForURL((url) => url.pathname === `/given/${FIXTURES.ids.sentInstance}`, { timeout: 15000 });
  check('After Resend, navigated back to Given detail', page.url().endsWith(`/given/${FIXTURES.ids.sentInstance}`));

  // ── Delivery-Failed detail → Correct (Edit email & resend) ───────────
  await page.goto(`${BASE}/given/${FIXTURES.ids.failedInstance}`);
  await page.waitForSelector('text=Gift not delivered', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Delivery-Failed detail shows the failure message', /couldn.t be delivered/i.test(body));
  check('Delivery-Failed detail has NO "Copy Gift link" (never exposes secure_token)', !/copy gift link/i.test(body));

  await page.getByRole('button', { name: /edit email & resend/i }).click();
  const newEmail = `delivered+lg-given-corrected-pw-${Date.now()}@resend.dev`;
  const emailInput = page.locator('#correctedEmail');
  await emailInput.fill('');
  await emailInput.fill(newEmail);
  await page.getByRole('button', { name: /edit email & resend/i }).click();
  // No separate "success" toast — the confirmation IS the view swapping
  // from the Delivery-Failed section to the real, freshly-refetched Sent
  // state (see GivenDetailScreen.jsx's own doc comment on this). Wait for
  // the actual new email text, not the word "Sent" alone (which can
  // already be present elsewhere on the page, e.g. a nav label).
  await page.waitForFunction((email) => document.body.innerText.includes(email), newEmail, { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Correct actually persisted the new recipient email', body.includes(newEmail));
  check('Corrected instance now shows Sent (no longer Delivery issue)', body.includes('Sent') && !/delivery issue/i.test(body));

  // ── Scheduled detail → Reschedule ────────────────────────────────────
  await page.goto(`${BASE}/given/${FIXTURES.ids.scheduledInstance}`);
  await page.waitForSelector('text=Given Gift', { timeout: 15000 });
  await page.getByRole('button', { name: /reschedule/i }).click();
  await page.waitForURL(/\/given\/.+\/reschedule$/, { timeout: 15000 });
  await page.waitForSelector('text=Reschedule Gift', { timeout: 15000 });

  const newDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('#rescheduleDate').fill(newDate);
  await page.locator('#rescheduleTime').fill('14:30');
  await page.getByRole('button', { name: /save new delivery time/i }).click();
  await page.waitForURL((url) => url.pathname === `/given/${FIXTURES.ids.scheduledInstance}`, { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('After Reschedule, Given detail shows the new date', body.includes(new Date(newDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })), body.match(/Scheduled for[^\n]*/)?.[0]);

  // Past-time rejection, client-side
  await page.goto(`${BASE}/given/${FIXTURES.ids.scheduledInstance}/reschedule`);
  await page.waitForSelector('text=Reschedule Gift', { timeout: 15000 });
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dateInput = page.locator('#rescheduleDate');
  await dateInput.evaluate((el) => { el.removeAttribute('min'); }); // bypass the browser's own date-picker min-date UI restriction to prove the JS validation itself catches it
  await dateInput.fill(yesterday);
  await page.locator('#rescheduleTime').fill('09:00');
  const saveBtn = page.getByRole('button', { name: /save new delivery time/i });
  check('Past reschedule time → Save button disabled client-side', await saveBtn.isDisabled());

  // ── Cancel scheduled delivery ─────────────────────────────────────────
  await page.goto(`${BASE}/given/${FIXTURES.ids.scheduledInstance}`);
  await page.waitForSelector('text=Given Gift', { timeout: 15000 });
  await page.getByRole('link', { name: /cancel scheduled delivery/i }).click();
  await page.waitForURL(/\/given\/.+\/cancel$/, { timeout: 15000 });
  await page.waitForSelector('text=Cancel scheduled delivery?', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Cancel sheet shows "does not issue a refund" copy', /does not issue a refund/i.test(body));

  await page.getByRole('button', { name: /^cancel delivery$/i }).click();
  await page.waitForURL((url) => url.pathname === `/given/${FIXTURES.ids.scheduledInstance}`, { timeout: 15000 });
  await page.waitForSelector('text=Delivery cancelled', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('After Cancel, detail shows "Delivery cancelled"', /delivery cancelled/i.test(body));
  check('After Cancel, "Cancel scheduled delivery" link is gone (already cancelled)', !/cancel scheduled delivery/i.test(body));
  check('After Cancel, Reschedule is still offered (round trip possible)', /reschedule/i.test(body));

  // ── Cross-account: a different customer cannot see this Given gift ──
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await signIn(page2, FIXTURES.otherAccount.email, FIXTURES.otherAccount.password);
  await page2.goto(`${BASE}/given/${FIXTURES.ids.sentInstance}`);
  await page2.waitForSelector('text=Gift not found', { timeout: 15000 });
  check('A different customer hitting the URL directly sees "Gift not found", not the real data', true);

  // ── Empty state ───────────────────────────────────────────────────────
  const context3 = await browser.newContext();
  const page3 = await context3.newPage();
  await signIn(page3, FIXTURES.emptyAccount.email, FIXTURES.emptyAccount.password);
  await page3.goto(`${BASE}/given`);
  await page3.waitForSelector('text=No Gifts given yet', { timeout: 15000 });
  check('Empty account shows "No Gifts given yet"', true);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
