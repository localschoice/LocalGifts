/**
 * TASK 34 — ERR-01 real, first-time coverage: "Lose network during a
 * mutation -> no false success, safe retry with no duplicate mutation."
 *
 * No prior script covered the CLIENT side of this (a genuine mid-flight
 * network failure on a real mutation) — smoke-test-checkout-intent.js
 * proves the SERVER-side backstop (Idempotency-Key replay,
 * payment_already_in_progress 409 reuse) but never simulates an actual
 * dropped connection from the browser. This does, using Playwright request
 * interception (`route.abort('failed')` — a genuine connection-level
 * failure, not an HTTP error response) on the real `/pay` call, for a
 * REAL gift, through the REAL Personalise -> Payment flow.
 *
 * Usage: node scripts/verify-err-01-network-loss.mjs '<fixtures JSON>' <giftId>
 */
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// pnpm's isolated node_modules means `dotenv` isn't reliably resolvable
// from this package — parse BACKEND/.env directly instead (same handful
// of vars every other frontend verify-*.mjs script that needs supabaseAdmin
// access has to source this way).
const envSrc = readFileSync(path.join(__dirname, '../../BACKEND/.env'), 'utf8');
const env = {};
for (const line of envSrc.split('\n')) {
  const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (m) env[m[1]] = m[2];
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const arg = process.argv[2];
const FIXTURES = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const GIFT_ID = process.argv[3];
if (!GIFT_ID) {
  console.error("Usage: node scripts/verify-err-01-network-loss.mjs '<fixtures JSON>' <giftId>");
  process.exit(1);
}
const BASE = 'http://localhost:3000';

let pass = 0, fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  console.log('\n🧪 ERR-01 — network loss during a real mutation (Payment)\n');

  // Sign in (guest checkout is allowed per spec §8, but signing in makes
  // the DB-side "how many payments/gift_instances resulted" check trivial
  // to scope by buyer_profile_id rather than a generated guest email).
  await page.goto(`${BASE}/sign-in`);
  await page.fill('#email', FIXTURES.email);
  await page.fill('#password', FIXTURES.password);
  await page.click('button[type=submit]');
  await page.waitForURL(/discover/, { timeout: 15000 });

  // Go straight to Personalise for this real gift (myself mode — simplest
  // valid path, no recipient fields required).
  await page.goto(`${BASE}/checkout/${GIFT_ID}/personalise/self`);
  await page.waitForSelector('text=Continue to payment', { timeout: 15000 });
  await page.click('text=Continue to payment');
  await page.waitForURL(/\/payment/, { timeout: 15000 });
  await page.waitForSelector('#buyerEmail', { timeout: 15000 });
  await page.fill('#buyerEmail', FIXTURES.email);

  const { count: beforeCount } = await sb.from('payments').select('*', { count: 'exact', head: true }).eq('product', 'lg_gift');

  // First attempt: kill the /pay request at the network level — a real
  // dropped connection, not a server error response.
  let payCallCount = 0;
  await page.route('**/api/lg/checkout/intent/*/pay', async (route) => {
    payCallCount++;
    if (payCallCount === 1) {
      await route.abort('failed');
    } else {
      await route.continue();
    }
  });

  await page.click('button:has-text("Pay")');
  await page.waitForTimeout(1500);

  const bodyAfterDrop = await page.textContent('body');
  check('No false success shown after a dropped connection (not navigated to a Mollie/thank-you page)', page.url().includes('/payment'), page.url());
  check('A real, honest error message is shown, not a silent failure', bodyAfterDrop.includes('Payment could not be started'));
  const payButtonAfterDrop = await page.locator('button:has-text("Pay")').first();
  check('Pay button is re-enabled (not stuck) — a real retry is possible', await payButtonAfterDrop.isEnabled());

  // Real retry — this time the request goes through for real.
  await page.click('button:has-text("Pay")');
  await page.waitForFunction(() => window.location.href.includes('mollie.com') || window.location.pathname.includes('/checkout/thank-you'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);

  check('Retry actually reached the real Mollie checkout (a genuine payment was created)', page.url().includes('mollie.com') || page.url().includes('checkout.mollie'), page.url());

  const { count: afterCount } = await sb.from('payments').select('*', { count: 'exact', head: true }).eq('product', 'lg_gift');
  check('Exactly ONE new payment row was created (the dropped attempt never reached the server, the retry did)', afterCount === beforeCount + 1, `before=${beforeCount} after=${afterCount}`);

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Script error:', err);
  process.exit(1);
});
