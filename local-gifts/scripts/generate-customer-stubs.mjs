/**
 * scripts/generate-customer-stubs.mjs — TASK 22, Part 2.
 *
 * Generates every customer-app stub route file from the single source of
 * truth, src/lib/customerRoutes.js — one page.js per unique `url`, each
 * rendering <CustomerStubPage> with that route's real mock image + guard.
 * A URL shared by multiple screen ids (the type/status-consolidated ones —
 * see customerRoutes.js's own header comment) gets ONE file, showing the
 * first-listed screen's mock (a real, specific mock — not a placeholder;
 * the others sharing that URL are documented in the page's own comment).
 *
 * Re-run this any time src/lib/customerRoutes.js changes — it's meant to
 * be a live generator, not a one-shot scaffold: it always overwrites its
 * own output routes, and never touches a page.js that isn't derived from
 * this data (hand-built real pages like /sign-in, /discover's eventual
 * real implementation, etc. are simply removed from CUSTOMER_ROUTES'
 * generation set — see GENERATED_ROUTE_KEYS below — once a later task
 * replaces the stub with real content).
 *
 * Usage: node scripts/generate-customer-stubs.mjs
 */
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { CUSTOMER_ROUTES } from '../src/lib/customerRoutes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const APP_DIR = join(ROOT, 'src', 'app', '(customer)');
const MOCK_DIR = join(ROOT, 'public', 'lg-mock');

// Shell (5-tab bottom nav, spec §2) vs. full-screen routes — decided here,
// once, not per-file. Confirmed against the real mocks, not assumed: the
// spec's own wording ("Detail, personalisation, payment, reveal, use,
// authentication and full-screen-state pages may hide the tab bar") names
// gift/place DETAIL, not Profile's own drill-down sub-pages — but
// `037_K01_Filter_and_Sort.png` shows Filter&Sort rendering as a bottom-
// sheet MODAL over Discover (Discover's own chrome dimmed behind it), not
// a separate full-nav page, so it's excluded here too. Sub-TABS of a shell
// page (Discover Places/Search, My Gifts Used, Given Scheduled, Favorites
// Places) keep the shell — they're a different selection within the same
// tab, not a drill-down. Profile's own sub-pages (`details`/`settings`)
// follow the merchant app's own established precedent for analogous
// "More" drill-downs (`more/profile`, `more/team`, ...) — PageHeader +
// back-navigation, no tab bar.
const SHELL_URLS = new Set([
  '/discover', '/discover/places', '/discover/search',
  '/my-gifts', '/my-gifts/used',
  '/given', '/given/scheduled',
  '/favorites', '/favorites/places',
  '/profile',
  '/support',
]);

// Verify every referenced mock file is real before generating anything.
let missingMocks = 0;
for (const r of CUSTOMER_ROUTES) {
  if (!existsSync(join(MOCK_DIR, r.mock))) {
    console.error(`❌ Missing mock file: ${r.mock} (routeKey: ${r.routeKey})`);
    missingMocks++;
  }
}
if (missingMocks > 0) {
  console.error(`\n${missingMocks} missing mock file(s) — fix src/lib/customerRoutes.js before generating.`);
  process.exit(1);
}

// Group by URL — one file per unique URL, listing every screen id/routeKey
// that shares it.
const byUrl = new Map();
for (const r of CUSTOMER_ROUTES) {
  if (!byUrl.has(r.url)) byUrl.set(r.url, []);
  byUrl.get(r.url).push(r);
}

function urlToFilePath(url) {
  // '/gift/[id]' -> src/app/(customer)/gift/[id]/page.js
  // '/discover' (shell) -> src/app/(customer)/(shell)/discover/page.js
  const segments = url.split('/').filter(Boolean);
  const base = SHELL_URLS.has(url) ? join(APP_DIR, '(shell)') : APP_DIR;
  return join(base, ...segments, 'page.js');
}

let written = 0;
let skipped = 0;
for (const [url, routes] of byUrl) {
  const primary = routes[0];

  if (primary.real) {
    skipped++;
    continue; // hand-built real page — never overwrite (see customerRoutes.js's own note on this route)
  }
  const filePath = urlToFilePath(url);
  mkdirSync(dirname(filePath), { recursive: true });

  const otherScreens = routes.slice(1);
  const screenListComment = routes.map((r) => `${r.screenId} ${r.routeKey} (${r.title})`).join(', ');

  const backendNote = primary.backendReady === false
    ? `\n * ⚠️ Backend does not exist yet for this action (confirmed in TASK 17/21 —\n * Reschedule/Cancel scheduled delivery have no endpoint) — this stub must\n * not be wired to a fake-working call once real content replaces it.`
    : '';

  const content = `/**
 * AUTO-GENERATED stub — scripts/generate-customer-stubs.mjs, from
 * src/lib/customerRoutes.js. Re-run the generator after editing that file;
 * don't hand-edit this one once real content replaces it (remove its
 * routeKey(s) from CUSTOMER_ROUTES' generation set first).
 *
 * Screen(s) at this URL: ${screenListComment}${backendNote}
 */
import { CustomerStubPage } from '@/components/customer/CustomerStubPage';

export default function Page() {
  return (
    <CustomerStubPage
      routeKey="${primary.routeKey}"
      title="${primary.title.replace(/"/g, '\\"')}"
      mock="${primary.mock}"
      guestAccessible={${primary.guestAccessible}}
${otherScreens.length ? `      otherScreens={${JSON.stringify(otherScreens.map((r) => ({ screenId: r.screenId, routeKey: r.routeKey, title: r.title })))}}\n` : ''}    />
  );
}
`;

  writeFileSync(filePath, content, 'utf8');
  written++;
}

console.log(`✅ Generated ${written} stub route file(s) (${skipped} real hand-built page(s) left untouched) for ${CUSTOMER_ROUTES.length} spec screen(s) under src/app/(customer)/`);
