/**
 * scripts/verify-onboarding-admin-mobile.mjs
 *
 * Onboarding Admin (Tracks 03+04) TASK 7 — real narrow-viewport (375px,
 * iPhone SE width) check across this track's own new admin routes, same
 * structural precedent as Give Admin's own `verify-give-admin-mobile.mjs`
 * (track 02, TASK 6) — not a "looks fine at desktop width" eyeball pass,
 * this measures `document.documentElement.scrollWidth` vs the viewport
 * width for real, in a real Chromium instance against the real running
 * admin dev server + real backend.
 *
 * Extends the precedent's own script rather than growing it further would
 * have meant importing Give Admin's specific gift/location fixture
 * plumbing this track has no use for — a dedicated new script was the
 * cleaner fit, investigated per this task's own instruction not to assume.
 *
 * Usage:
 *   node scripts/verify-onboarding-admin-mobile.mjs '<fixture JSON or path>' [partnerId] [adminPort]
 *
 * `partnerId` is optional — omit it to check the Review Detail route's
 * genuine "not found" state (still a real, valid layout to check for
 * horizontal clipping); pass a real partner id (one with a
 * partner_onboarding_reviews row) for full coverage of that page's real
 * content instead.
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: node scripts/verify-onboarding-admin-mobile.mjs '<fixture JSON or path>' [partnerId] [adminPort]");
  process.exit(1);
}
const FIXTURE = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const PARTNER_ID = process.argv[3] || '00000000-0000-0000-0000-000000000000';
const PORT = process.argv[4] || '3002';
const BASE = `http://localhost:${PORT}`;
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log(`\n=== TASK 7 — Onboarding Admin mobile/narrow-viewport check (375px) ===\n`);
  try {
    await runChecks();
  } finally {
    await cleanup();
  }
  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

async function cleanup() {
  await supabaseAdmin.from('admin_users').delete().eq('id', FIXTURE.id);
}

const VIEWS = [
  { name: 'Business reviews (queue)', path: '/admin/onboarding' },
  { name: 'Review Detail', path: `/admin/onboarding/${PARTNER_ID}` },
  { name: 'Localgifts — Gift Reviews tab', path: '/admin/lg?tab=gift-reviews' },
];

async function runChecks() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(FIXTURE.email);
  await page.getByLabel('Password').fill(FIXTURE.password);
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL('**/admin', { timeout: 15000 });

  for (const view of VIEWS) {
    await page.goto(`${BASE}${view.path}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500); // let async data settle
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    check(`${view.name} (${view.path}): no horizontal clipping`, scrollWidth <= clientWidth + 1, `scrollWidth=${scrollWidth} clientWidth=${clientWidth}`);
  }

  // Real accessibility spot-check, task 7's own ask — the Gift Reviews tab
  // deep-link must actually land ON that tab, not just the page's default.
  await page.goto(`${BASE}/admin/lg?tab=gift-reviews`, { waitUntil: 'networkidle' });
  const activeTabLabel = await page.locator('[role="tab"][data-state="active"]').first().innerText().catch(() => null);
  check('Gift Reviews tab deep-link lands on the correct tab (not the default Instances tab)', !!activeTabLabel && /gift reviews/i.test(activeTabLabel), activeTabLabel);

  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
