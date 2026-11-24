/**
 * Investigation script — user report: "on personalise I select myself and
 * don't have to fill the form (good), but on payment it wants me to fill
 * 'your name' and 'your email' which is also not needed."
 *
 * Checks, with a REAL signed-in customer account driven through the actual
 * app in a real browser (fake-JWT-in-localStorage technique, same as
 * verify-favorites-flow.mjs):
 *   1. Does buyer_email/buyer_name actually pre-fill from the account,
 *      or does the signed-in user see blank fields (a real bug)?
 *   2. Can Pay be clicked with ZERO typing once signed in (i.e. is this
 *      only ever a "fill it in" prompt for a GUEST, never a signed-in user)?
 *
 * Usage: node scripts/verify-myself-checkout-buyer-fields.mjs
 * Requires: backend :3001, local-gifts :3000 both running.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const BASE = 'http://localhost:3000';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🔎 Investigating: buyer name/email requirement on Payment for a signed-in "myself" purchase\n');

  const email = `myself-checkout-${RUN}@example.com`;
  const password = `SmokeTest!${RUN}`;
  const { data: authUser } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Myself Buyer' },
  });
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Myself Buyer', email, locale: 'en' });

  const { data: signIn } = await supabaseAdmin.auth.signInWithPassword({ email, password });
  const session = signIn.session;

  const giftsRes = await axios.get(`${API}/api/lg/gifts`, { params: { limit: 5 } });
  const gift = giftsRes.data.gifts[0];
  check('found a real purchasable gift', !!gift);

  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', (msg) => console.log('  [console]', msg.type(), msg.text()));
  page.on('pageerror', (err) => console.log('  [pageerror]', err.message));
  page.on('response', (res) => {
    if (res.url().includes('/api/lg/checkout')) console.log('  [net]', res.status(), res.url());
  });
  await page.goto(BASE);
  await page.evaluate(({ session, apiUrl }) => {
    const projectRef = new URL(apiUrl).hostname; // not used directly; key below matches supabase-js's own storageKey convention
  }, { session, apiUrl: process.env.NEXT_PUBLIC_SUPABASE_URL });

  // Real Supabase storageKey format: sb-<project-ref>-auth-token
  const projectRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];
  await page.evaluate(({ key, session }) => {
    localStorage.setItem(key, JSON.stringify(session));
  }, { key: `sb-${projectRef}-auth-token`, session });

  console.log('\n── Step 1: land on Personalise, choose "myself" ──');
  await page.goto(`${BASE}/checkout/${gift.id}/personalise/self`, { timeout: 60000 }); // "For myself" comes from the Gift page route now
  await page.waitForTimeout(3500); // let the intent create + session hydrate

  const continueBtn = page.getByRole('button', { name: /continue|next|review/i }).first();
  await continueBtn.click().catch(() => {});
  await page.waitForURL((url) => url.pathname.includes('/payment'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);

  console.log('  current url:', page.url());
  check('landed on the Payment screen', page.url().includes('/payment'), page.url());

  console.log('\n── Step 2: are buyer name/email pre-filled from the signed-in account? ──');
  const nameVal = await page.locator('#buyerName').inputValue().catch(() => null);
  const emailVal = await page.locator('#buyerEmail').inputValue().catch(() => null);
  console.log(`  [debug] buyerName field = "${nameVal}"`);
  console.log(`  [debug] buyerEmail field = "${emailVal}"`);
  check('buyerEmail is pre-filled with the signed-in account email (no typing needed)', emailVal === email, `got "${emailVal}"`);
  check('buyerName is pre-filled from the account (no typing needed)', !!nameVal, `got "${nameVal}"`);

  console.log('\n── Step 3: can Pay be clicked with ZERO typing? ──');
  const payBtn = page.getByRole('button', { name: /pay €/i }).first();
  await payBtn.click();
  await page.waitForTimeout(6000);
  const urlAfterPay = page.url();
  console.log('  url after clicking Pay untouched:', urlAfterPay);
  console.log('  [debug] body after pay click:', (await page.locator('body').innerText()).slice(0, 500).replace(/\n+/g, ' | '));
  check('Pay proceeds without the user typing anything (redirected to Mollie or thank-you)', urlAfterPay.includes('mollie.com') || urlAfterPay.includes('thank-you'), urlAfterPay);

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
  await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);

  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
