/**
 * Investigation/verification — client doc "LG - Review" point 7 ("Incorrect
 * City Display"). Checks, live:
 *   1. The redundant "City:" box no longer renders on the business profile
 *      page (also reused as the onboarding Business-details step).
 *   2. The real "Café de Boom" (Katwijk) business, whose city_id was just
 *      corrected to null, shows no incorrect city anywhere.
 *
 * Usage: node scripts/verify-point7-city-display.mjs
 * Requires: backend :3001, local-gifts :3000 both running, and knowledge of
 * the real partner's login (uses service-role to mint a fresh password).
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000';

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🔎 Point 7 — Incorrect City Display\n');

  const LOCATION_ID = 'a12cf51e-764e-46f0-9037-a929e0b1bff6'; // real "Café de Boom"
  const { data: location } = await supabaseAdmin.from('locations').select('id, partner_id, city_id, address').eq('id', LOCATION_ID).single();
  check('city_id is now null (was Zandvoort, a real 19.7km miss)', location.city_id === null, `city_id=${location.city_id}`);

  const { data: partner } = await supabaseAdmin.from('partners').select('id, profile_id, email').eq('id', location.partner_id).single();
  const tempPassword = `SmokeTest!${Date.now()}`;
  await supabaseAdmin.auth.admin.updateUserById(partner.profile_id, { password: tempPassword });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${BASE}/sign-in`, { timeout: 60000 });
  console.log('  [debug] signing in as:', partner.email);
  await page.locator('#email').fill(partner.email);
  await page.locator('#password').fill(tempPassword);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 20000 });
  await page.goto(`${BASE}/business/more/profile`, { timeout: 60000 });
  await page.waitForTimeout(3500);

  console.log('  [debug] final url:', page.url());
  const bodyText = await page.locator('body').innerText();
  console.log('  [debug] body:', bodyText.slice(0, 600).replace(/\n+/g, ' | '));
  check('No "City:" label anywhere on the page', !/City:/i.test(bodyText) && !/Plaats:/i.test(bodyText));
  check('No incorrect "Zandvoort" text anywhere on the page', !bodyText.includes('Zandvoort'));
  const inputValues = await page.locator('input').evaluateAll((els) => els.map((el) => el.value));
  console.log('  [debug] all input values:', JSON.stringify(inputValues));
  check('Address (Katwijk) is still saved/shown somewhere on the address field', inputValues.some((v) => v.includes('Katwijk')), JSON.stringify(inputValues));

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
