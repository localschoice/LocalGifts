import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  const consoleMessages = [];
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.text().includes('hydrate') || msg.text().includes('Hydrat') || msg.text().includes('Warning:')) {
      consoleMessages.push(`[${msg.type()}] ${msg.text()}`);
    }
  });

  page.on('pageerror', err => {
    consoleMessages.push(`[PAGE_ERROR] ${err.message}`);
  });

  console.log('1. Testing direct load: http://localhost:3000/give/what-you-know');
  await page.goto('http://localhost:3000/give/what-you-know', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  console.log('2. Testing flow: /give -> click budget -> click continue');
  await page.goto('http://localhost:3000/give', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const budgetBtn = page.locator('button:has-text("Up to €25"), button:has-text("Tot €25")').first();
  if (await budgetBtn.count() > 0) {
    await budgetBtn.click();
  }
  const continueBtn = page.locator('button:has-text("Continue"), button:has-text("Verder")').first();
  if (await continueBtn.count() > 0) {
    await continueBtn.click();
  }
  await page.waitForTimeout(1500);

  console.log('3. Selecting a wish and continuing to /give/results');
  const wishBtn = page.locator('button[aria-pressed]').first();
  if (await wishBtn.count() > 0) {
    await wishBtn.click();
  }
  const findGiftsBtn = page.locator('button:has-text("Find"), button:has-text("Vind"), button:has-text("gift options")').first();
  if (await findGiftsBtn.count() > 0) {
    await findGiftsBtn.click();
  }
  await page.waitForTimeout(2000);

  console.log('=== CONSOLE MESSAGES / ERRORS ===');
  console.log(consoleMessages.length ? consoleMessages.join('\n') : 'NONE (CLEAN)');
  
  await browser.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
