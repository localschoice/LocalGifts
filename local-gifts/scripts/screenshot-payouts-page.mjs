import { chromium } from '../node_modules/playwright/index.mjs';

const BASE = 'http://localhost:3000';
const [, , email, password, outPath] = process.argv;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 1400 } });
await page.setViewportSize({ width: 420, height: 1400 });

await page.goto(`${BASE}/sign-in`);
await page.getByLabel(/email/i).fill(email);
await page.locator('#password').fill(password);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
await page.waitForTimeout(800);

await page.goto(`${BASE}/business/more/payouts`, { waitUntil: 'load' });
await page.waitForTimeout(4000);
await page.screenshot({ path: outPath, fullPage: true });
console.log('saved', outPath);
await browser.close();
