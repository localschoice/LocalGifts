import { chromium } from '../node_modules/playwright/index.mjs';

const BASE = 'http://localhost:3000';
const [, , email, password] = process.argv;
let pass = 0, fail = 0;
function check(label, cond) { if (cond) { pass++; console.log(`  ✅ ${label}`); } else { fail++; console.log(`  ❌ ${label}`); } }

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${BASE}/sign-in`);
await page.getByLabel(/email/i).fill(email);
await page.locator('#password').fill(password);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 15000 });
await page.goto(`${BASE}/business/more/payouts`, { waitUntil: 'load' });
await page.waitForTimeout(2500);

check('The banner\'s "Add bank details" button is visible', await page.getByRole('button', { name: 'Add bank details' }).count() > 0);
await page.getByRole('button', { name: 'Add bank details' }).click();
await page.waitForTimeout(500);
check('[CORE] Clicking it opens the real edit form (IBAN field now visible)', await page.getByPlaceholder('IBAN').count() > 0);

console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail > 0 ? 1 : 0);
