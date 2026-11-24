import { chromium } from '../node_modules/playwright/index.mjs';

const ADMIN_BASE = 'http://localhost:3002';
const [, , adminEmail, adminPassword, partnerName] = process.argv;

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

// Artificially slow down the verify/create-batch/mark-paid network calls
// so a genuine spinner (if the code renders one) has time to be observed
// — a fast local response could look "instant" even with correct spinner
// code, which would be a false negative for this diagnosis.
await page.route('**/api/admin/lg-payouts/**', async (route) => {
  await new Promise((r) => setTimeout(r, 1500));
  await route.continue();
});

await page.goto(ADMIN_BASE, { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL((url) => url.pathname.startsWith('/admin'), { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(600);

await page.goto(`${ADMIN_BASE}/admin/payouts`, { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.getByRole('button', { name: 'LocalGifts' }).click();
await page.waitForTimeout(800);

await page.getByText(partnerName).first().click();
await page.waitForTimeout(1000);

const createBatchButton = page.getByRole('button', { name: 'Create payout batch' });
console.log('Create payout batch button visible:', await createBatchButton.count() > 0, 'disabled:', await createBatchButton.isDisabled().catch(() => 'n/a'));

await createBatchButton.click();
await page.waitForTimeout(300);
const confirmButton = page.getByRole('button', { name: 'Create batch' });
console.log('Confirm dialog "Create batch" button visible:', await confirmButton.count() > 0);
await confirmButton.click();

console.log('Clicked — sampling DOM every 150ms for 2s...');
for (let i = 0; i < 13; i++) {
  const hasSpinnerText = await page.getByText('Creating…').count();
  const hasAnimateSpin = await page.locator('.animate-spin').count();
  console.log(`  t=${i * 150}ms  "Creating…" text present: ${hasSpinnerText > 0}  .animate-spin elements: ${hasAnimateSpin}`);
  await page.waitForTimeout(150);
}

await page.screenshot({ path: '/tmp/admin-payout-spinner-mid-click.png' });
await browser.close();
