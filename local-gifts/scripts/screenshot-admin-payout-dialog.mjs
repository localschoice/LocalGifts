import { chromium } from '../node_modules/playwright/index.mjs';

const ADMIN_BASE = 'http://localhost:3002';
const [, , adminEmail, adminPassword, partnerName, outPath] = process.argv;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });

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

await page.screenshot({ path: outPath });
console.log('saved', outPath);
await browser.close();
