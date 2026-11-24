import { chromium } from '../node_modules/playwright/index.mjs';

const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #49 — Terms checkbox, real browser\n');
  const browser = await chromium.launch();
  const page = await browser.newPage();

  await page.goto(`${BASE}/sign-up?type=customer`.replace('type=customer', ''), { waitUntil: 'load' });
  await page.getByText('Create a customer account').click();
  await page.waitForTimeout(500);

  const checkbox = page.locator('#customer-terms');
  check('The Terms checkbox renders on the real customer sign-up form', await checkbox.count() === 1);
  check('The Terms checkbox starts UNCHECKED', !(await checkbox.isChecked()));

  await page.getByLabel('Name').fill('Playwright Test');
  await page.getByLabel('Email').fill(`point49-browser-${Date.now()}@example.com`);
  await page.locator('#password').fill('SmokeTest!123');
  await page.locator('#confirmPassword').fill('SmokeTest!123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForTimeout(800);
  check('[THE CORE CHECK] Submitting WITHOUT checking the Terms box shows a real validation error, does not submit', await page.getByText('You must agree to the Terms and Privacy Policy').count() > 0);
  check('Still on the sign-up form, not on the "check your inbox" success screen', !(await page.getByText('Check your inbox').count() > 0));

  const termsLink = page.getByRole('link', { name: 'Terms' });
  const href = await termsLink.getAttribute('href');
  check('The Terms link points to the real, publicly reachable page', href === '/profile/terms', href);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
