import { readFileSync } from 'fs';
import { chromium } from '../node_modules/playwright/index.mjs';

const ADMIN_BASE = 'http://localhost:3002';
const SCREENSHOT_DIR = (process.env.SHOTS || '/tmp/point46-screenshots');

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  const f = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const browser = await chromium.launch();

  for (const [vpName, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
    const context = await browser.newContext({ viewport: vp });
    const page = await context.newPage();
    await page.goto(ADMIN_BASE, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(800);
    await page.locator('#email').fill(f.admin.email);
    await page.locator('#password').fill(f.admin.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => url.pathname.startsWith('/admin'), { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1000);
    check(`[${vpName}] Real admin login succeeds`, page.url().includes('/admin'), page.url());

    await page.goto(`${ADMIN_BASE}/admin/lg`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check(`[${vpName}] Admin LG page: no horizontal overflow`, !overflow);
    const navCount = await page.locator('nav, aside, [role="navigation"]').count();
    check(`[${vpName}] Admin navigation chrome renders`, navCount > 0, `count=${navCount}`);
    await page.screenshot({ path: `${SCREENSHOT_DIR}\\${vpName}-admin-lg-v2.png` }).catch(() => {});
    await context.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
