/**
 * scripts/verify-mygifts-flow.mjs — TASK 27 real end-to-end verification
 * (My Gifts list, My Gift Detail, Use Gift, live balance refresh, empty
 * state), same Playwright-driven pattern TASK 26's verify-reveal-flow.mjs
 * established (per working style principle #4 — curl-only checks miss
 * real bugs).
 *
 * Fixtures (a real account owning one instance in every state under test,
 * plus a second empty account) come from a BACKEND-side script (needs
 * supabaseAdmin, which this frontend project deliberately doesn't have):
 *
 *   cd BACKEND && node scripts/setup-mygifts-playwright-fixtures.js > /tmp/fixtures.json
 *   cd local-gifts && node scripts/verify-mygifts-flow.mjs "$(cat /tmp/fixtures.json)" ../BACKEND
 *
 * The second argument is the BACKEND directory — this script shells out to
 * `scripts/redeem-instance-serverside.js` there to simulate a redemption
 * happening on a DIFFERENT device (staff's) while the Use screen is open,
 * for the live-balance-refresh check.
 *
 * Requires: `playwright` resolvable (same ad hoc posture as TASK 25/26's
 * own verification, not added to package.json), both dev servers running
 * (backend :3001, frontend :3000).
 */
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';

if (!process.argv[2] || !process.argv[3]) {
  console.error("Usage: node scripts/verify-mygifts-flow.mjs '<fixtures JSON>' ../BACKEND");
  process.exit(1);
}

const FIXTURES = JSON.parse(process.argv[2]);
const BACKEND_DIR = process.argv[3];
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

function redeemServerSide(instanceId) {
  const out = execFileSync('node', ['scripts/redeem-instance-serverside.js', instanceId, '2000'], { cwd: BACKEND_DIR, encoding: 'utf8' });
  const lastLine = out.trim().split('\n').filter(Boolean).pop();
  return JSON.parse(lastLine);
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log('\n🧪 TASK 27 — My Gifts / Use Gift Playwright verification\n');

  // ── Sign in as owner ──────────────────────────────────────────────────
  await signIn(page, FIXTURES.owner.email, FIXTURES.owner.password);
  check('sign-in redirected away from /sign-in', !page.url().includes('/sign-in'));

  // ── My Gifts (Active) list ───────────────────────────────────────────
  await page.goto(`${BASE}/my-gifts`);
  await page.waitForSelector('text=Dinner for Two', { timeout: 15000 });
  let body = await page.evaluate(() => document.body.innerText);
  check('Active tab shows the active Offer', body.includes('Dinner for Two'));
  check('Active tab shows the active Value gift', body.includes('Gift Credit'));
  check('Active tab shows the partially-redeemed remaining balance (€30)', /€\s?30\s*remaining/.test(body), body.match(/€\s?\d+\s*remaining/g)?.join(','));

  // ── My Gifts (Used) list ─────────────────────────────────────────────
  await page.goto(`${BASE}/my-gifts/used`);
  await page.waitForSelector('text=Dinner for Two', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Used tab shows the fully-redeemed Offer', body.includes('Dinner for Two'));

  // ── Detail: active Offer → tap through to Use ────────────────────────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.activeOffer}`);
  await page.waitForSelector('text=My Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Offer Detail shows "Use this Gift" CTA', body.includes('Use this Gift'));
  await page.getByRole('button', { name: /use this gift/i }).click();
  await page.waitForURL(/\/my-gifts\/.+\/use$/, { timeout: 15000 });
  await page.waitForSelector('text=Use Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Use screen (Offer) shows a real QR', await page.locator('img[alt="Redemption QR code"]').count() === 1);
  check('Use screen (Offer) shows a secret code section', /secret code/i.test(body));
  check('Use screen (Offer) shows staff-only messaging', /only staff can redeem/i.test(body));
  check('Use screen never mentions a redeem button/amount input', !/redeem now|enter amount/i.test(body));

  // ── Detail: partially-redeemed Value gift ────────────────────────────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.partialValue}`);
  await page.waitForSelector('text=My Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Partially-redeemed Value shows correct remaining balance', body.includes('€30') && /remaining/i.test(body));
  check('Partially-redeemed Value shows progress/used amount', body.includes('€20') && /used/i.test(body));
  check('Partially-redeemed Value still has a Use CTA (still usable)', body.includes('Use this Gift'));

  // ── Detail: fully-redeemed Offer → no Use CTA ────────────────────────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.usedOffer}`);
  await page.waitForSelector('text=My Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Used Offer shows "already been used" copy', /already been used/i.test(body));
  check('Used Offer has NO Use CTA', !body.includes('Use this Gift'));
  check('Used Offer shows "no active QR or code"', /no active qr or code/i.test(body));

  // ── Detail: expired Offer → no Use CTA ───────────────────────────────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.expiredOffer}`);
  await page.waitForSelector('text=My Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Expired Offer shows "Expired" heading', /expired/i.test(body));
  check('Expired Offer has NO Use CTA', !body.includes('Use this Gift'));

  // ── Detail: refunded Value → no Use CTA, real refunded_at date ───────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.refundedValue}`);
  await page.waitForSelector('text=My Gift', { timeout: 15000 });
  body = await page.evaluate(() => document.body.innerText);
  check('Refunded Value shows "Gift refunded" heading', /gift refunded/i.test(body));
  check('Refunded Value has NO Use CTA', !body.includes('Use this Gift'));
  check('Refunded Value shows a real refund date (not generic-only copy)', /refunded on \d{1,2} \w+ \d{4}/i.test(body), body.match(/refunded[^.]*\./i)?.[0]);

  // ── Direct visit to /use for a non-usable gift bounces to Detail ─────
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.expiredOffer}/use`);
  await page.waitForURL((url) => !url.pathname.endsWith('/use'), { timeout: 15000 });
  check('Direct /use visit for an expired gift redirects to Detail', page.url().endsWith(`/my-gifts/${FIXTURES.ids.expiredOffer}`));

  // ── LIVE balance refresh: Use screen open, redemption happens server-side, focus-refetch picks it up ──
  await page.goto(`${BASE}/my-gifts/${FIXTURES.ids.liveRefreshValue}/use`);
  await page.waitForSelector('text=Use Gift', { timeout: 15000 });
  let liveBody = await page.evaluate(() => document.body.innerText);
  check('Live-refresh Use screen initially shows full €50 remaining', /€\s?50\s*remaining/.test(liveBody), liveBody.match(/€\s?\d+\s*remaining/g)?.join(','));

  // Simulate a redemption happening on a DIFFERENT device (staff) — a
  // direct server-side DB write, deliberately never through this app's UI
  // or any customer-facing API call.
  const result = redeemServerSide(FIXTURES.ids.liveRefreshValue);
  check('server-side redemption produced the expected new state', result.status === 'partially_redeemed' && result.balance_after_cents === 3000, JSON.stringify(result));

  // Simulate the customer looking back at their phone. A real OS-level tab
  // switch is what TanStack Query's `refetchOnWindowFocus` listens for
  // (`window.addEventListener('visibilitychange'/'focus', ...)`) — but
  // headless Chromium never actually changes `document.visibilityState`
  // for a backgrounded tab (verified directly: opening a second real tab
  // and using `page.bringToFront()` left the original page's
  // `visibilityState` at 'visible' throughout — a real headless-Chromium
  // limitation, not an app issue). Overriding the read-only
  // `visibilityState` getter directly and dispatching the same events
  // TanStack listens to is the standard workaround for exercising this in
  // a headless E2E run; a real (non-headless) browser tab switch fires the
  // identical listener path this exercises.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    window.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });

  await page.waitForFunction(
    () => document.body.innerText.includes('used successfully') || document.body.innerText.includes('Gift updated'),
    { timeout: 15000 }
  ).catch(() => {});
  liveBody = await page.evaluate(() => document.body.innerText);
  check('Live redemption detected — confirmation screen shown ("Gift updated")', /gift updated|used successfully/i.test(liveBody), liveBody.slice(0, 300));
  check('Live redemption confirmation shows correct new balance (€30 remaining)', /€\s?30/.test(liveBody));

  // ── Empty state ───────────────────────────────────────────────────────
  // A SEPARATE browser context (not just a new tab) — `context` already
  // carries the owner's signed-in session in localStorage; reusing it for
  // a second account would just have /sign-in bounce straight past the
  // form since a session already exists.
  const context2 = await browser.newContext();
  const page2 = await context2.newPage();
  await signIn(page2, FIXTURES.emptyAccount.email, FIXTURES.emptyAccount.password);
  await page2.goto(`${BASE}/my-gifts`);
  // "My Gifts" alone matches the bottom-nav label too (present before the
  // list even fetches) — wait for the actual empty-state copy instead.
  await page2.waitForSelector('text=No Gifts yet', { timeout: 15000 });
  const emptyBody = await page2.evaluate(() => document.body.innerText);
  check('Empty account shows "No Gifts yet"', /no gifts yet/i.test(emptyBody));
  check('Empty state has a way back into Discover', /discover gifts/i.test(emptyBody));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
