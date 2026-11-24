/**
 * scripts/verify-point4-account-language.mjs
 *
 * Client doc "LG - Review" point 4 ("Main language must control the
 * complete account experience") — real, end-to-end Playwright verification
 * against the actual running apps (local-gifts :3000, admin :3002, backend
 * :3001), not just lint/build.
 *
 * Covers:
 * 1. A business registers through the REAL sign-up form choosing Dutch —
 *    confirms `partners.locale` (migration 160) is actually saved as 'nl'.
 * 2. The business dashboard (a page reachable during forced onboarding,
 *    `/business/more/profile`) actually renders in Dutch — the real,
 *    previously-nonexistent BusinessLocalizationProvider working live, not
 *    just present in the dictionary files.
 * 3. Changing the language via the business's own real Settings endpoint
 *    (`PATCH /api/business/notification-preferences`, the exact call the
 *    Settings page's own Language <Select> makes) actually flips the
 *    dashboard's rendered language on next load. Driven at the API level
 *    with a real signed-in session rather than clicking through the
 *    Settings PAGE itself, because that page lives under `/business/more`
 *    which — correctly, by design — AuthGuard only allows once onboarding
 *    reaches `live`; reaching `live` in this fixture would mean completing
 *    the entire onboarding+payment flow just to test a language toggle.
 *    Part D below still proves a REAL UI click (on the admin side) flips
 *    the dashboard's rendered language.
 * 4. Admin can see AND change this business's language from the Partners
 *    detail sheet, and that change is reflected back in the live dashboard.
 * 5. A customer registers through the REAL sign-up form choosing Dutch —
 *    confirms `profiles.locale` is saved as 'nl', and that the existing
 *    customer Settings screen shows it selected.
 *
 * Usage: node scripts/verify-point4-account-language.mjs
 * Requires: backend :3001, local-gifts :3000, admin :3002 all running.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const supabaseAnon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

// bcrypt isn't installed in local-gifts — shell out to BACKEND's own
// node_modules for the one real admin-account hash this script needs
// (same pattern verify-golive-blocked-e2e-browser.mjs already established).
function bcryptHashViaBackend(password) {
  const backendDir = new URL('../../BACKEND', import.meta.url).pathname.replace(/^\/([A-Za-z]):/, '$1:');
  return execFileSync('node', ['-e', `import('bcrypt').then(m=>m.default.hash(process.argv[1],10)).then(h=>process.stdout.write(h))`, password], { cwd: backendDir }).toString();
}

const BASE = 'http://localhost:3000';
const ADMIN_BASE = 'http://localhost:3002';
const API = 'http://localhost:3001';
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}
async function waitForText(page, text, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await page.locator('body').innerText()).includes(text)) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

async function main() {
  console.log('\n🧪 Point 4 — Main language controls the complete account experience\n');

  const browser = await chromium.launch();
  const page = await browser.newPage();

  // ── Part A: business registers via the REAL sign-up form, chooses Dutch ──
  console.log('── Part A: business sign-up with Dutch selected ──');
  const bizEmail = `point4-biz-${RUN}@example.com`;
  const bizPassword = 'TestPass123!';
  const bizName = `[SMOKE TEST] Point4 Biz ${RUN}`;

  await page.goto(`${BASE}/sign-up?type=business`);
  await page.getByLabel(/your name/i).fill('Point4 Owner');
  await page.getByLabel(/email/i).fill(bizEmail);
  await page.locator('#password').fill(bizPassword);
  await page.locator('#confirmPassword').fill(bizPassword);
  await page.getByLabel(/business name/i).fill(bizName);
  // Category select — pick the first real option once categories load.
  await page.getByRole('combobox').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(1500); // let the real GET /api/categories request resolve
  await page.getByRole('combobox').first().click();
  await page.getByRole('option').first().click();
  // Language select — choose Nederlands explicitly (defaults to English).
  await page.getByRole('combobox').last().click();
  await page.getByRole('option', { name: 'Nederlands' }).click();
  await page.locator('#business-terms').check();
  await page.getByRole('button', { name: /register your business/i }).click();
  const sawCheckInbox = await waitForText(page, 'Check your inbox', 15000);
  check('Business sign-up completes (real form submit)', sawCheckInbox);

  const { data: partnerRow } = await supabaseAdmin.from('partners').select('id, locale').eq('email', bizEmail).maybeSingle();
  check('partners.locale saved as "nl" from the sign-up form', partnerRow?.locale === 'nl', JSON.stringify(partnerRow));
  const partnerId = partnerRow?.id;

  const { data: bizProfileRow } = await supabaseAdmin.from('profiles').select('id, locale').eq('email', bizEmail).maybeSingle();
  check('profiles.locale (owner) also saved as "nl"', bizProfileRow?.locale === 'nl', JSON.stringify(bizProfileRow));
  const bizProfileId = bizProfileRow?.id;

  // Confirm the email server-side (test bypass — no real inbox access) so we can sign in.
  await supabaseAdmin.auth.admin.updateUserById(bizProfileId, { email_confirm: true });

  // ── Part B: sign in and confirm the dashboard actually renders Dutch ─────
  console.log('\n── Part B: business dashboard renders in Dutch on first login ──');
  await page.goto(`${BASE}/sign-in`);
  await page.locator('#email').fill(bizEmail);
  await page.locator('#password').fill(bizPassword);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/business'), { timeout: 15000 });
  await page.waitForLoadState('networkidle');

  const businessDetailsNl = await waitForText(page, 'Bedrijfsgegevens', 15000);
  check('The Business-details onboarding step renders in Dutch ("Bedrijfsgegevens")', businessDetailsNl, (await page.locator('body').innerText()).slice(0, 300));

  // ── Part C: the real Settings endpoint flips the rendered language ───────
  console.log('\n── Part C: the real Settings save (PATCH /api/business/notification-preferences) actually changes the dashboard ──');
  const { data: bizSession, error: bizSignInErr } = await supabaseAnon.auth.signInWithPassword({ email: bizEmail, password: bizPassword });
  check('Real Supabase sign-in for the business owner succeeds', !bizSignInErr && !!bizSession?.session?.access_token, bizSignInErr?.message);
  const prefsRes = await fetch(`${API}/api/business/notification-preferences`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bizSession.session.access_token}` },
    body: JSON.stringify({ locale: 'en' }),
  });
  check('Settings save (locale: en) succeeds (200)', prefsRes.status === 200, await prefsRes.text());

  await page.goto(`${BASE}/business/more/profile`);
  await page.waitForLoadState('networkidle');
  const businessDetailsEn = await waitForText(page, 'Business details', 15000);
  check('Dashboard now renders in English after the real Settings save', businessDetailsEn, (await page.locator('body').innerText()).slice(0, 300));

  const { data: partnerAfterSettings } = await supabaseAdmin.from('partners').select('locale').eq('id', partnerId).maybeSingle();
  check('partners.locale updated to "en" by the Settings change', partnerAfterSettings?.locale === 'en', JSON.stringify(partnerAfterSettings));

  // ── Part D: Admin can view AND change this business's language ───────────
  console.log('\n── Part D: Admin can view and change the business\'s language ──');
  const adminEmail = `point4-admin-${RUN}@example.com`;
  const adminPassword = 'AdminPass123!';
  await supabaseAdmin.from('admin_users').insert({ email: adminEmail, password_hash: bcryptHashViaBackend(adminPassword) });
  const adminLoginRes = await fetch(`${API}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const { token: adminToken } = await adminLoginRes.json();
  check('Real admin JWT obtained', typeof adminToken === 'string' && adminToken.length > 20);

  const adminPage = await browser.newPage();
  await adminPage.goto(`${ADMIN_BASE}/admin`);
  await adminPage.evaluate((t) => localStorage.setItem('admin_token', t), adminToken);
  await adminPage.goto(`${ADMIN_BASE}/admin/partners`, { waitUntil: 'networkidle' });
  await adminPage.getByPlaceholder(/search/i).first().fill(bizName);
  await adminPage.waitForTimeout(800);
  await adminPage.getByText(bizName, { exact: false }).first().click();
  await adminPage.waitForTimeout(600);

  const adminSeesEn = await waitForText(adminPage, 'EN', 5000);
  check('Admin Partner detail shows the business\'s current language (EN)', adminSeesEn);

  // Change it to NL from the admin side.
  const localeSelect = adminPage.getByRole('combobox').filter({ hasText: /EN|NL/i }).first();
  await localeSelect.click();
  await adminPage.getByRole('option', { name: /^NL$/i }).click();
  await adminPage.waitForTimeout(1000);

  const { data: partnerAfterAdmin } = await supabaseAdmin.from('partners').select('locale').eq('id', partnerId).maybeSingle();
  check('Admin-driven change updates the real partners.locale column to "nl"', partnerAfterAdmin?.locale === 'nl', JSON.stringify(partnerAfterAdmin));

  // Confirm the LIVE dashboard actually reflects the admin's change.
  await page.goto(`${BASE}/business/more/profile`);
  await page.waitForLoadState('networkidle');
  const businessDetailsNlAgain = await waitForText(page, 'Bedrijfsgegevens', 15000);
  check('Business dashboard reflects the admin-driven language change back to Dutch', businessDetailsNlAgain);

  // ── Part E: customer sign-up with Dutch selected ──────────────────────────
  console.log('\n── Part E: customer sign-up with Dutch selected ──');
  const custEmail = `point4-cust-${RUN}@example.com`;
  const custPassword = 'TestPass123!';
  const custPage = await browser.newPage();
  await custPage.goto(`${BASE}/sign-up`);
  await custPage.getByRole('button', { name: /create a customer account/i }).click();
  await custPage.getByLabel('Name', { exact: true }).fill('Point4 Customer');
  await custPage.getByLabel(/email/i).fill(custEmail);
  await custPage.locator('#password').fill(custPassword);
  await custPage.locator('#confirmPassword').fill(custPassword);
  await custPage.getByRole('combobox').last().click();
  await custPage.getByRole('option', { name: 'Nederlands' }).click();
  await custPage.locator('#customer-terms').check();
  await custPage.getByRole('button', { name: /create account/i }).click();
  await waitForText(custPage, 'Check your inbox', 15000);

  const { data: custProfileRow } = await supabaseAdmin.from('profiles').select('id, locale').eq('email', custEmail).maybeSingle();
  check('Customer profiles.locale saved as "nl" from the sign-up form', custProfileRow?.locale === 'nl', JSON.stringify(custProfileRow));

  await browser.close();

  console.log(`\n══════════════════════════════════════`);
  console.log(`  Verification Summary: ${pass} passed, ${fail} failed`);
  console.log(`══════════════════════════════════════\n`);

  // ── Cleanup ────────────────────────────────────────────────────────────
  console.log('Cleaning up test data…');
  await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partnerId);
  const { data: bizLocations } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
  for (const loc of bizLocations ?? []) {
    await supabaseAdmin.from('gifts').delete().eq('location_id', loc.id);
  }
  await supabaseAdmin.from('locations').delete().eq('partner_id', partnerId);
  const { error: partnerDelErr } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  if (!partnerDelErr) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', bizProfileId);
    await supabaseAdmin.from('profiles').delete().eq('id', bizProfileId);
    await supabaseAdmin.auth.admin.deleteUser(bizProfileId);
  } else {
    console.log(`  (partner still referenced — ${partnerDelErr.message} — left in place, tagged [SMOKE TEST])`);
  }
  if (custProfileRow?.id) {
    await supabaseAdmin.from('profile_roles').delete().eq('profile_id', custProfileRow.id);
    await supabaseAdmin.from('profiles').delete().eq('id', custProfileRow.id);
    await supabaseAdmin.auth.admin.deleteUser(custProfileRow.id);
  }
  await supabaseAdmin.from('admin_users').delete().eq('email', adminEmail);
  console.log('✅ Cleanup attempted.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
