/**
 * scripts/verify-point43-place-page-browser.mjs
 *
 * Pre-launch #43 — real-browser confirmation that the category subtitle
 * now renders on the Place Detail page, and the dead "View all" button is
 * genuinely gone (not just removed from the JSX source, confirmed live in
 * the rendered DOM).
 *
 * Usage: node scripts/verify-point43-place-page-browser.mjs
 * Requires: local-gifts dev server on :3000, backend on :3001.
 */
import { chromium } from '../node_modules/playwright/index.mjs';

const FRONTEND = 'http://localhost:3000';
const API = 'http://localhost:3001';

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #43 — Place page, real browser check\n');

  const setupRes = await fetch(`${API}/api/lg/places?limit=1`);
  const setupBody = await setupRes.json();
  const anyPlace = setupBody.places?.[0];
  if (!anyPlace) throw new Error('No real place found to test against — seed data missing.');

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(`${FRONTEND}/place/${anyPlace.id}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);

  const categoryText = await page.locator('h1').locator('xpath=following-sibling::p[1]').first().textContent().catch(() => null);
  check('The category subtitle renders under the business name on the hero (real DOM read)', !!categoryText?.trim(), categoryText);

  const viewAllButton = page.getByText(/View all \(/);
  const viewAllCount = await viewAllButton.count();
  check('[THE CORE CHECK] The dead "View all (N)" button no longer renders anywhere on the page', viewAllCount === 0, `found ${viewAllCount} instance(s)`);

  const giftsHeading = page.getByRole('heading', { name: 'Gifts from this place' });
  check('The Gifts section heading still renders (section itself untouched)', await giftsHeading.count() > 0);

  await browser.close();

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
