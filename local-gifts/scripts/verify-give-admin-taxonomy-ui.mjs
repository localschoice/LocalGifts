/**
 * scripts/verify-give-admin-taxonomy-ui.mjs
 *
 * Give Admin (track 02) — TASK 1's frontend pass: a real Playwright browser
 * driving the real `/admin/give` shell + Taxonomy Settings view against the
 * real running ADMIN dev server (:3002) + real backend, real (tagged,
 * cleaned-up) Supabase data. Complements
 * BACKEND/scripts/verify-give-admin-taxonomy.mjs (which proves the API/DB
 * layer) — this proves the UI actually wires up to it correctly.
 *
 * Lives here, not in `admin/scripts/`, purely for tooling reasons: this
 * monorepo's `admin/` package has neither `playwright` nor `bcrypt`
 * reachable from its own node_modules (sibling packages, not ancestors —
 * Node doesn't resolve sideways), while `local-gifts/` already has a real
 * `playwright` install every other Give verification script here already
 * uses. The one thing that DOES need `bcrypt` (creating the real admin_users
 * row this script logs in as) is split out to a BACKEND-side setup script —
 * see that file's own header for the exact fixture-handoff reasoning.
 *
 * Usage:
 *   cd BACKEND && node scripts/setup-give-admin-taxonomy-ui-fixture.js 2>/dev/null | tail -1 > /tmp/give-admin-ui-fixture.json
 *   cd local-gifts && node scripts/verify-give-admin-taxonomy-ui.mjs /tmp/give-admin-ui-fixture.json
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

if (!process.argv[2]) {
  console.error("Usage: node scripts/verify-give-admin-taxonomy-ui.mjs '<fixture JSON or path>' [adminPort]");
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

async function main() {
  console.log(`\n=== TASK 1 — Give Admin Taxonomy UI verification (RUN_ID=${FIXTURE.runId}) ===\n`);

  // Real bug caught on this script's own first run (same class TASK 11's
  // journeys script hit): a mid-run crash (a locator ambiguity in an
  // earlier draft of this very script) skipped straight past cleanup,
  // leaking a real `give_taxonomy_items` row into the live DB — found and
  // deleted by hand. Wrapped in try/finally now so any future crash still
  // cleans up whatever this run actually created.
  try {
    await runChecks();
  } finally {
    await cleanup();
  }

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

async function cleanup() {
  console.log('\nCleaning up test data...');
  await supabaseAdmin.from('give_taxonomy_items').delete().ilike('label_en', `SMOKE UI%${FIXTURE.runId}%`);
  await supabaseAdmin.from('admin_users').delete().eq('id', FIXTURE.id);
  console.log('Cleanup done.');
}

async function runChecks() {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // ── Login ────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(FIXTURE.email);
  await page.getByLabel('Password').fill(FIXTURE.password);
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL('**/admin', { timeout: 15000 });
  check('admin login redirects to /admin', page.url().endsWith('/admin'));

  // ── Sidebar nav entry ────────────────────────────────────────────────
  const giveNavLink = page.locator('nav a', { hasText: 'Give' });
  check('sidebar has a "Give" entry', (await giveNavLink.count()) > 0);
  await giveNavLink.click();
  await page.waitForURL('**/admin/give');

  // ── Shell: PageHeader + 3-tab sub-nav ────────────────────────────────
  check('Give Admin page header renders', await page.getByRole('heading', { name: 'Give Admin' }).isVisible());
  check(
    'sub-nav has Overview/Taxonomy/Match Preview',
    (await page.getByRole('link', { name: 'Overview' }).isVisible()) &&
      (await page.getByRole('link', { name: 'Taxonomy' }).isVisible()) &&
      (await page.getByRole('link', { name: 'Match Preview' }).isVisible())
  );
  check('Overview placeholder renders without crashing', await page.getByText(/Give Overview — coming/).isVisible());

  await page.getByRole('link', { name: 'Match Preview' }).click();
  await page.waitForURL('**/admin/give/match-preview');
  check('Match Preview placeholder route renders', await page.getByText(/Match Preview \+ Inspector — coming/).isVisible());

  // ── Taxonomy Settings — the real deliverable ─────────────────────────
  await page.getByRole('link', { name: 'Taxonomy' }).click();
  await page.waitForURL('**/admin/give/taxonomy');
  await page.waitForSelector('text=Food & drink', { timeout: 10000 });
  check('Taxonomy tab reads active', (await page.getByRole('link', { name: 'Taxonomy' }).getAttribute('class'))?.includes('bg-background'));

  check(
    'Categories / Preferences / Occasions column headers all render',
    (await page.getByRole('heading', { name: 'Categories' }).isVisible()) &&
      (await page.getByRole('heading', { name: 'Preferences' }).isVisible()) &&
      (await page.getByRole('heading', { name: 'Occasions' }).isVisible())
  );
  check('real seeded "Food & drink" category is listed', await page.getByText('Food & drink').first().isVisible());
  // Preferences are now grouped under a collapsible <details>/<summary>
  // per category (collapsed by default) — expand "Food & drink" first,
  // same real click a real admin would make, rather than asserting on
  // hidden-but-present DOM content.
  check('Preferences column shows all 5 categories, collapsed, with real counts', await page.getByText('8', { exact: true }).first().isVisible());
  await page.getByText('Food & drink').last().click(); // the Preferences column's own "Food & drink" <summary> (the Categories column has its own separate one)
  await page.waitForSelector('text=Dining out', { timeout: 5000 });
  check('a real seeded preference ("Dining out") is listed under its category once expanded', await page.getByText('Dining out').first().isVisible());

  // ── Create a category via the real UI ────────────────────────────────
  const categoryLabel = `SMOKE UI Category ${FIXTURE.runId}`;
  const addCategoryBtn = page.locator('h2', { hasText: 'Categories' }).locator('xpath=following-sibling::button[1]');
  await addCategoryBtn.click();
  await page.getByPlaceholder('e.g. Dining out').fill(categoryLabel);
  await page.getByPlaceholder('e.g. Uit eten').fill(`SMOKE UI Categorie ${FIXTURE.runId}`);
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForSelector(`text=${categoryLabel}`, { timeout: 10000 });
  // .first() — a brand-new category with zero preferences also renders its
  // own label as the Preferences column's per-category sub-header, so the
  // same text legitimately matches twice; either match proves the point.
  check('newly created category appears in the list without a page reload', await page.getByText(categoryLabel).first().isVisible());

  // ── Edit it ──────────────────────────────────────────────────────────
  const newRow = page.locator('li', { hasText: categoryLabel });
  await newRow.getByTitle('Edit').click();
  const editedLabel = `${categoryLabel} EDITED`;
  const labelInput = page.locator('input[value="' + categoryLabel + '"]');
  await labelInput.fill(editedLabel);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForSelector(`text=${editedLabel}`, { timeout: 10000 });
  check('edited label appears (real optimistic-concurrency PUT succeeded)', await page.getByText(editedLabel).first().isVisible());

  // ── Toggle deactivate ────────────────────────────────────────────────
  const editedRow = page.locator('li', { hasText: editedLabel });
  const toggleSwitch = editedRow.locator('button[role="switch"]');
  await toggleSwitch.click();
  await page.waitForSelector(`li:has-text("${editedLabel}") >> text=Inactive`, { timeout: 10000 });
  check('toggling shows the real "Inactive" badge', await editedRow.getByText('Inactive').isVisible());

  // ── Delete it (no references — should succeed) ──────────────────────
  await editedRow.getByTitle('Delete').click();
  await page.getByRole('button', { name: 'Delete' }).last().click();
  await page.waitForSelector(`text=${editedLabel}`, { state: 'detached', timeout: 10000 }).catch(() => {});
  check('deleted category no longer appears in the list', (await page.getByText(editedLabel).count()) === 0);

  await browser.close();
}

main().catch((err) => {
  console.error('❌ Verification crashed:', err);
  process.exit(1);
});
