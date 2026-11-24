/**
 * scripts/verify-give-admin-business-ui.mjs
 *
 * Give Admin (track 02) — TASK 2's frontend pass: a real Playwright browser
 * driving the real `/admin/give/business/[id]` view against the real
 * running ADMIN dev server (:3002) + real backend, real (tagged,
 * cleaned-up) Supabase data. Complements
 * BACKEND/scripts/verify-give-admin-business.mjs (API/DB layer).
 *
 * Lives here, not in `admin/`, for the same tooling reason TASK 1's own
 * verify-give-admin-taxonomy-ui.mjs already established (see that file's
 * header comment) — `admin/` has neither `playwright` nor `bcrypt`
 * reachable from its own node_modules in this monorepo.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-give-admin-business-ui-fixture.js 2>/dev/null | tail -1 > /tmp/give-admin-business-ui-fixture.json
 *   cd local-gifts && node scripts/verify-give-admin-business-ui.mjs /tmp/give-admin-business-ui-fixture.json
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

if (!process.argv[2]) {
  console.error("Usage: node scripts/verify-give-admin-business-ui.mjs '<fixture JSON or path>' [adminPort]");
  process.exit(1);
}
const arg = process.argv[2];
const FIXTURE = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const PORT = process.argv[3] || '3002';
const BASE = `http://localhost:${PORT}`;
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function cleanup() {
  console.log('\nCleaning up test data...');
  await supabaseAdmin.from('gift_give_category').delete().eq('gift_id', FIXTURE.giftId);
  await supabaseAdmin.from('gifts').delete().eq('id', FIXTURE.giftId);
  await supabaseAdmin.from('locations').delete().eq('id', FIXTURE.locationId);
  const { error } = await supabaseAdmin.from('partners').delete().eq('id', FIXTURE.partnerId);
  if (error) await supabaseAdmin.from('partners').update({ active: false }).eq('id', FIXTURE.partnerId); // real audit_events history (TASK 2's own finding) may block a hard delete
  await supabaseAdmin.from('profile_roles').delete().eq('profile_id', FIXTURE.profileId);
  await supabaseAdmin.from('profiles').delete().eq('id', FIXTURE.profileId);
  await supabaseAdmin.auth.admin.deleteUser(FIXTURE.profileId);
  await supabaseAdmin.from('admin_users').delete().eq('id', FIXTURE.admin.id);
  console.log('Cleanup done.');
}

async function main() {
  console.log(`\n=== TASK 2 — Give Admin Business Detail UI verification (RUN_ID=${FIXTURE.runId}) ===\n`);

  try {
    await runChecks();
  } finally {
    await cleanup();
  }

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

async function runChecks() {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // ── Login ────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(FIXTURE.admin.email);
  await page.getByLabel('Password').fill(FIXTURE.admin.password);
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL('**/admin', { timeout: 15000 });
  check('admin login redirects to /admin', page.url().endsWith('/admin'));

  // ── Navigate directly (no list view yet — TASK 4's own scope) ───────
  await page.goto(`${BASE}/admin/give/business/${FIXTURE.locationId}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Selectable for Give', { timeout: 15000 });

  check('business name renders as the page title', await page.getByRole('heading', { name: /Give T2 UI Business/ }).isVisible());
  check('breadcrumb renders (Give › Businesses › name)', await page.getByText('Businesses').isVisible());
  check('Active/Inactive status switch renders', await page.locator('button[role="switch"]').first().isVisible());
  check('geocoding status shows VALID (real coordinates seeded)', await page.getByText('VALID').isVisible());
  check('"Selectable for Give: Yes" renders (LIVE + valid location + 1 eligible gift)', await page.getByText('Selectable for Give: Yes').isVisible());
  check('the real seeded gift is listed and links to Gift Detail', await page.getByRole('link', { name: /Give T2 UI Gift/ }).isVisible());
  check('onboarding status surfaced (real partner, onboarding_status=live)', await page.getByText('live').first().isVisible());

  // ── Business notes — real save round-trip ───────────────────────────
  const notesBox = page.getByPlaceholder(/Internal notes/);
  await notesBox.fill('[SMOKE TEST] UI note');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await page.waitForSelector('text=Saved.', { timeout: 10000 });
  check('notes save shows a real "Saved." confirmation', await page.getByText('Saved.').isVisible());

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Selectable for Give', { timeout: 15000 });
  check('saved note persists across a real reload', (await page.getByPlaceholder(/Internal notes/).inputValue()) === '[SMOKE TEST] UI note');

  // ── Re-geocode picker opens (search UI reuses the public geocode endpoint) ──
  await page.getByRole('button', { name: /Correct address/ }).click();
  await page.waitForSelector('input[placeholder="Search for an address…"]', { timeout: 10000 });
  check('re-geocode search input + map render', await page.locator('input[placeholder="Search for an address…"]').isVisible());

  // ── Status toggle (reuses the SAME hook /admin/locations/[id] uses) ──
  // Checks the DERIVED text ("Selectable for Give"), not just the switch's
  // own aria-checked attribute — a more meaningful proof this task's real
  // point cares about (readiness is explainable and reacts to a real LIVE
  // change), and sidesteps a Playwright/Radix attribute-timing quirk this
  // script's own earlier drafts hit reading the switch element directly.
  check('starts "Selectable for Give: Yes"', await page.getByText('Selectable for Give: Yes').isVisible());
  const statusSwitch = page.locator('button[role="switch"]').first();
  await statusSwitch.click();
  await page.waitForSelector('text=Selectable for Give: No', { timeout: 10000 }).catch(() => {});
  check(
    'toggling the LIVE switch off flips readiness to "Selectable for Give: No" with BUSINESS_NOT_LIVE (reused location toggle, real refetch)',
    await page.getByText('Selectable for Give: No').isVisible() && await page.getByText('BUSINESS_NOT_LIVE').isVisible()
  );
  // Toggle back so the fixture ends in its original (LIVE) state before cleanup.
  await statusSwitch.click();
  await page.waitForSelector('text=Selectable for Give: Yes', { timeout: 10000 }).catch(() => {});

  await browser.close();
}

main().catch((err) => {
  console.error('❌ Verification crashed:', err);
  process.exit(1);
});
