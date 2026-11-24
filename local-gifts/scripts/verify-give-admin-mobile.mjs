/**
 * scripts/verify-give-admin-mobile.mjs
 *
 * Give Admin (track 02) TASK 6, item 5 — real narrow-viewport (375px,
 * iPhone SE width, the tightest common breakpoint) check across all 5
 * Give Admin views. Not a "looks fine at desktop width" eyeball pass —
 * this measures `document.documentElement.scrollWidth` vs the viewport
 * width for real, in a real Chromium instance against the real running
 * admin dev server + real backend + real live data.
 *
 * Usage:
 *   node scripts/verify-give-admin-mobile.mjs '<fixture JSON or path>' <giftId> <locationId> [adminPort]
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

const arg = process.argv[2];
const GIFT_ID = process.argv[3];
const LOCATION_ID = process.argv[4];
if (!arg || !GIFT_ID || !LOCATION_ID) {
  console.error("Usage: node scripts/verify-give-admin-mobile.mjs '<fixture JSON or path>' <giftId> <locationId> [adminPort]");
  process.exit(1);
}
const FIXTURE = arg.trim().startsWith('{') ? JSON.parse(arg) : JSON.parse(readFileSync(arg.trim(), 'utf8'));
const PORT = process.argv[5] || '3002';
const BASE = `http://localhost:${PORT}`;
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log(`\n=== TASK 6 — Give Admin mobile/narrow-viewport check (375px) ===\n`);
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
  { name: 'Give Overview', path: '/admin/give' },
  { name: 'Taxonomy Settings', path: '/admin/give/taxonomy' },
  { name: 'Match Preview', path: '/admin/give/match-preview' },
  { name: 'Business Detail', path: `/admin/give/business/${LOCATION_ID}` },
  { name: 'Gift Detail', path: `/admin/give/gifts/${GIFT_ID}` },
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

  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
