/**
 * Investigation — same user report, but as a GUEST (no signed-in session),
 * which is almost certainly what was actually being tested: does the
 * Payment screen genuinely block a guest "for myself" purchase until they
 * type a name/email?
 *
 * Usage: node scripts/verify-guest-myself-checkout.mjs
 * Requires: backend :3001, local-gifts :3000 both running.
 */
import { chromium } from 'playwright';
import axios from 'axios';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const BASE = 'http://localhost:3000';

async function main() {
  console.log('\n🔎 Guest "for myself" checkout — is the buyer name/email prompt real? ("also not needed"?)\n');

  const giftsRes = await axios.get(`${API}/api/lg/gifts`, { params: { limit: 5 } });
  const gift = giftsRes.data.gifts[0];
  console.log('  gift:', gift.title_en, gift.id);

  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('response', (res) => {
    if (res.url().includes('/api/lg/checkout')) console.log('  [net]', res.status(), res.url());
  });

  await page.goto(`${BASE}/checkout/${gift.id}/personalise/self`, { timeout: 60000 }); // "For myself" comes from the Gift page route now
  await page.waitForTimeout(3000);
  console.log('\n  [debug] body on Personalise (myself selected):', (await page.locator('body').innerText()).slice(0, 400).replace(/\n+/g, ' | '));

  const continueBtn = page.getByRole('button', { name: /continue|next|review/i }).first();
  await continueBtn.click().catch(() => {});
  await page.waitForURL((url) => url.pathname.includes('/payment'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  console.log('  current url:', page.url());

  const nameVal = await page.locator('#buyerName').inputValue().catch(() => null);
  const emailVal = await page.locator('#buyerEmail').inputValue().catch(() => null);
  console.log(`  [debug] buyerName field (guest) = "${nameVal}"`);
  console.log(`  [debug] buyerEmail field (guest) = "${emailVal}"`);

  console.log('\n  Clicking Pay with BOTH fields left blank...');
  const payBtn = page.getByRole('button', { name: /pay €/i }).first();
  await payBtn.click();
  await page.waitForTimeout(1500);
  console.log('  url after clicking Pay (blank fields):', page.url());
  console.log('  [debug] body after pay click (blank):', (await page.locator('body').innerText()).slice(0, 500).replace(/\n+/g, ' | '));

  await browser.close();
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
