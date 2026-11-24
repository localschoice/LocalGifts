import { chromium } from '../node_modules/playwright/index.mjs';

const ADMIN_BASE = 'http://localhost:3002';
const API = 'http://localhost:3001';
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #27 — Admin payout toggle + sidebar, real browser\n');

  const { email, password } = JSON.parse(process.argv[2]);

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(ADMIN_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/admin'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);

  check('The "Shared" sidebar group renders', await page.getByText('Shared').count() > 0);
  const sharedPayoutsLink = page.getByRole('link', { name: 'Payouts' });
  check('Payouts nav item exists (now under Shared)', await sharedPayoutsLink.count() > 0);

  await sharedPayoutsLink.first().click();
  await page.waitForURL('**/admin/payouts', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);

  check('LocalsChoice / LocalGifts toggle buttons both render', await page.getByRole('button', { name: 'LocalsChoice' }).count() > 0 && await page.getByRole('button', { name: 'LocalGifts' }).count() > 0);

  await page.getByRole('button', { name: 'LocalGifts' }).click();
  await page.waitForTimeout(800);
  const bodyText = await page.locator('body').innerText();
  check('Switching to LocalGifts does not crash the page (real content still rendered)', bodyText.includes('Business') || bodyText.includes('businesses'));

  await browser.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
