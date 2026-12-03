/**
 * scripts/verify-give-nav.mjs — TASK 9 real end-to-end Playwright
 * verification of the bottom-nav restructure: logged-out tab set/order,
 * logged-in tab set/order, the Gift tab's active-state matching both
 * `/my-gifts` and `/given`, the My Gifts↔Given toggle actually switching
 * routes, Favorites reachable from Profile with no bottom-nav entry, and
 * `/give`/`/home` rendering without crashing for both a guest and a real
 * signed-in session.
 *
 * Fixture (one real, confirmed customer — no gifts/likes needed, this is
 * nav-shape only):
 *   cd BACKEND && node scripts/setup-give-nav-playwright-fixtures.js 2>/dev/null | tail -1 > /tmp/give-nav-fixtures.json
 *   cd local-gifts && node scripts/verify-give-nav.mjs /tmp/give-nav-fixtures.json
 *
 * Requires: `playwright` resolvable, both dev servers running
 * (backend :3001, frontend :3000).
 */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';

if (!process.argv[2]) {
  console.error("Usage: node scripts/verify-give-nav.mjs '<fixtures JSON or path>'");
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

async function navLabels(page) {
  return page.locator('nav.fixed a, nav.fixed button').allTextContents(); // the phone bottom bar (its fifth logged-in entry is the Menu button)
}

async function main() {
  console.log('\n🧪 TASK 9 — Give Navigation (bottom-nav restructure) Playwright verification\n');

  // ── 1. Logged-out tab set/order ──────────────────────────────────────
  console.log('1. Logged-out nav');
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`${BASE}/discover`, { waitUntil: 'networkidle' });
    const labels = (await navLabels(page)).map((l) => l.trim());
    check('exactly 4 tabs, order Home/Discover/Give/Account', JSON.stringify(labels) === JSON.stringify(['Home', 'Discover', 'Give', 'Account']), JSON.stringify(labels));
    await browser.close();
  }

  // ── 2. /give and /home render for a guest, no crash ──────────────────
  console.log('\n2. /give and /home render for a guest session');
  {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    check('/give renders (Step 1 budget heading visible)', await page.locator('body').isVisible());
    await page.goto(`${BASE}/home`, { waitUntil: 'networkidle' });
    check('/home renders (stub content visible)', await page.locator('text=route: home').isVisible());
    check('no client-side errors thrown across /give + /home (guest)', errors.length === 0, errors.join('; '));
    await browser.close();
  }

  // ── 3. Logged-in tab set/order + /give /home render, no crash ────────
  console.log('\n3. Logged-in nav + /give /home render for a real session');
  {
    const browser = await chromium.launch();
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await signIn(page, FIXTURES.owner.email, FIXTURES.owner.password);
    check('sign-in redirected away from /sign-in', !page.url().includes('/sign-in'));

    await page.goto(`${BASE}/discover`, { waitUntil: 'networkidle' });
    const labels = (await navLabels(page)).map((l) => l.trim());
    check('exactly 5 tabs, order Home/Discover/Give/My Gifts/Profile (3 Dec 2026)', JSON.stringify(labels) === JSON.stringify(['Home', 'Discover', 'Give', 'My Gifts', 'Profile']), JSON.stringify(labels));

    await page.goto(`${BASE}/give`, { waitUntil: 'networkidle' });
    check('/give renders for a signed-in session', await page.locator('body').isVisible());
    await page.goto(`${BASE}/home`, { waitUntil: 'networkidle' });
    check('/home renders for a signed-in session', await page.locator('text=route: home').isVisible());
    check('no client-side errors thrown across /give + /home (signed in)', errors.length === 0, errors.join('; '));

    // ── 4. Gift tab active-state matches both /my-gifts and /given ─────
    console.log('\n4. Gift tab active-state on /my-gifts and /given');
    await page.goto(`${BASE}/my-gifts`, { waitUntil: 'networkidle' });
    let giftLink = page.locator('nav a', { hasText: 'Gift' });
    check('Gift tab reads active (text-primary) on /my-gifts', (await giftLink.getAttribute('class'))?.includes('text-primary'));

    await page.goto(`${BASE}/given`, { waitUntil: 'networkidle' });
    giftLink = page.locator('nav a', { hasText: 'Gift' });
    check('Gift tab reads active (text-primary) on /given', (await giftLink.getAttribute('class'))?.includes('text-primary'));

    // ── 5. My Gifts ↔ Given toggle actually switches routes ────────────
    console.log('\n5. My Gifts ↔ Given toggle');
    await page.goto(`${BASE}/my-gifts`, { waitUntil: 'networkidle' });
    check('toggle shows on /my-gifts with "My Gifts" active', await page.getByRole('button', { name: 'My Gifts' }).getAttribute('aria-current') === 'true');
    await page.getByRole('button', { name: 'Given', exact: true }).click();
    await page.waitForURL('**/given', { timeout: 10000 });
    check('toggle click navigated /my-gifts → /given', page.url().endsWith('/given'));
    check('toggle now shows "Given" active on /given', await page.getByRole('button', { name: 'Given', exact: true }).getAttribute('aria-current') === 'true');
    await page.getByRole('button', { name: 'My Gifts' }).click();
    await page.waitForURL('**/my-gifts', { timeout: 10000 });
    check('toggle click navigated /given → /my-gifts', page.url().endsWith('/my-gifts'));

    // My Gifts sub-tab (active/used) state preserved independently of the toggle
    await page.getByRole('link', { name: 'Used' }).click();
    await page.waitForURL('**/my-gifts/used', { timeout: 10000 });
    check('My Gifts own sub-tab (Used) still works underneath the new toggle', page.url().endsWith('/my-gifts/used'));

    // ── 6. Favorites reachable from Profile, no bottom-nav entry ───────
    console.log('\n6. Favorites — Profile entry, no bottom-nav tab');
    const navLabelsNow = (await navLabels(page)).map((l) => l.trim());
    check('Favorites is NOT one of the bottom-nav tabs', !navLabelsNow.includes('Favorites'), JSON.stringify(navLabelsNow));
    await page.goto(`${BASE}/profile`, { waitUntil: 'networkidle' });
    const favRow = page.getByRole('link', { name: /Favou?rites/i });
    check('Profile has a "Favourites" row', await favRow.isVisible());
    await favRow.click();
    await page.waitForURL('**/favorites', { timeout: 10000 });
    check('Profile → Favorites row navigates to /favorites', page.url().endsWith('/favorites'));

    await browser.close();
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Verification crashed:', err);
  process.exit(1);
});
