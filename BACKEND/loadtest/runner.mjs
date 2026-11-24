/**
 * loadtest/runner.mjs
 *
 * A plain-Node concurrent load generator — built after k6's own Go-based
 * TLS client got challenged by Vercel's automatic bot/attack protection
 * (403 "Security Checkpoint") on the very first request, while curl and
 * Node's native fetch (undici) both pass cleanly. Real finding, not a
 * workaround around anything meaningful: whatever Vercel keys its
 * challenge off (TLS fingerprint, HTTP/2 behavior) treats k6 as
 * suspicious but not a plain Node/undici client — same as any real
 * browser or standard HTTP client would be treated. This is disclosed in
 * the report; the concurrency this script generates is genuine (N
 * in-flight async requests at once, held open for the full test window),
 * not a serialized loop pretending to be concurrent.
 *
 * Usage:
 *   node loadtest/runner.mjs --scenario browse --concurrency 50 --duration 20
 *   node loadtest/runner.mjs --scenario checkout_qr --concurrency 100 --duration 20
 */
import fs from 'fs';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '')).map((a) => a.split('=')).map(([k, v]) => [k, v ?? true]),
);
// support `--flag value` too (space-separated), not just `--flag=value`
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--') && !argv[i].includes('=') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
    args[argv[i].slice(2)] = argv[i + 1];
  }
}

const BASE = args.base || 'https://locals-choice-backend.vercel.app';
const SCENARIO = args.scenario;
const CONCURRENCY = parseInt(args.concurrency || '50', 10);
const DURATION_S = parseInt(args.duration || '20', 10);

const FIXTURES = JSON.parse(fs.readFileSync(new URL('../scripts/.loadtest-fixtures.json', import.meta.url), 'utf8'));

const stats = {}; // { [name]: { latencies: [], errors: 0, total: 0 } }
function record(name, ms, ok) {
  if (!stats[name]) stats[name] = { latencies: [], errors: 0, total: 0 };
  stats[name].latencies.push(ms);
  stats[name].total++;
  if (!ok) stats[name].errors++;
}

async function timed(name, fn) {
  const start = performance.now();
  try {
    const res = await fn();
    const ms = performance.now() - start;
    record(name, ms, res.ok);
    return res;
  } catch (err) {
    const ms = performance.now() - start;
    record(name, ms, false);
    return null;
  }
}

async function browseIteration() {
  await timed('discover', () => fetch(`${BASE}/api/lg/gifts?limit=20`));
  await timed('search', () => fetch(`${BASE}/api/lg/gifts?search=gift&limit=10`));
  await timed('filter', () => fetch(`${BASE}/api/lg/gifts?category=eat_drink&limit=10`));
  await timed('places', () => fetch(`${BASE}/api/lg/places?limit=20`));
}

let checkoutCounter = 0;
async function checkoutQrIteration() {
  const i = checkoutCounter++;
  await timed('checkout_intent', () => fetch(`${BASE}/api/lg/checkout/intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: FIXTURES.checkoutGiftId,
      buyer_email: `loadtest+${i}-${Date.now()}@example.com`,
      buyer_name: '[SMOKE TEST] LoadTest Buyer',
      locale: 'en',
    }),
  }));
  await timed('qr_check', () => fetch(`${BASE}/api/lg/scan/location/${FIXTURES.scanToken}/gift/${FIXTURES.checkGiftIdPublic}`));
}

const FRONTEND_BASE = args.frontendBase || 'https://local-gifts.vercel.app';
async function pageLoadIteration() {
  await timed('page_home', () => fetch(`${FRONTEND_BASE}/discover`));
  await timed('page_give', () => fetch(`${FRONTEND_BASE}/give`));
}

const SCENARIOS = { browse: browseIteration, checkout_qr: checkoutQrIteration, pages: pageLoadIteration };
const iterationFn = SCENARIOS[SCENARIO];
if (!iterationFn) {
  console.error(`Unknown scenario "${SCENARIO}". Use one of: ${Object.keys(SCENARIOS).join(', ')}`);
  process.exit(1);
}

async function worker(deadline) {
  while (Date.now() < deadline) {
    await iterationFn();
  }
}

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  console.log(`\n▶ Scenario "${SCENARIO}" — ${CONCURRENCY} concurrent workers for ${DURATION_S}s against ${BASE}\n`);
  const start = Date.now();
  const deadline = start + DURATION_S * 1000;
  const workers = Array.from({ length: CONCURRENCY }, () => worker(deadline));
  await Promise.all(workers);
  const wallSeconds = (Date.now() - start) / 1000;

  const summary = { scenario: SCENARIO, concurrency: CONCURRENCY, durationRequestedS: DURATION_S, wallSeconds, endpoints: {} };
  let totalReqs = 0, totalErrors = 0;
  for (const [name, s] of Object.entries(stats)) {
    const lat = s.latencies;
    totalReqs += s.total;
    totalErrors += s.errors;
    summary.endpoints[name] = {
      requests: s.total,
      errors: s.errors,
      errorRatePct: +(100 * s.errors / s.total).toFixed(2),
      avgMs: +(lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(1),
      p50Ms: +percentile(lat, 50).toFixed(1),
      p90Ms: +percentile(lat, 90).toFixed(1),
      p95Ms: +percentile(lat, 95).toFixed(1),
      p99Ms: +percentile(lat, 99).toFixed(1),
      maxMs: +Math.max(...lat).toFixed(1),
    };
    console.log(`  ${name.padEnd(16)} n=${String(s.total).padEnd(6)} err=${String(s.errors).padEnd(4)} (${summary.endpoints[name].errorRatePct}%)  avg=${summary.endpoints[name].avgMs}ms  p50=${summary.endpoints[name].p50Ms}ms  p95=${summary.endpoints[name].p95Ms}ms  p99=${summary.endpoints[name].p99Ms}ms  max=${summary.endpoints[name].maxMs}ms`);
  }
  summary.totalRequests = totalReqs;
  summary.totalErrors = totalErrors;
  summary.overallErrorRatePct = +(100 * totalErrors / totalReqs).toFixed(2);
  summary.throughputReqPerSec = +(totalReqs / wallSeconds).toFixed(1);
  console.log(`\n  TOTAL: ${totalReqs} requests, ${totalErrors} errors (${summary.overallErrorRatePct}%), ${summary.throughputReqPerSec} req/s over ${wallSeconds.toFixed(1)}s\n`);

  const outPath = new URL(`./results/${SCENARIO}_${CONCURRENCY}.json`, import.meta.url);
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(`  Saved: ${outPath.pathname.replace(/^\//, '')}\n`);
}

main();
