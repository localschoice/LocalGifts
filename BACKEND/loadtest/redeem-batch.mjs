/**
 * loadtest/redeem-batch.mjs
 *
 * Real, mutating QR-redemption throughput sample — each of the pre-seeded
 * [SMOKE TEST] gift instances can only be redeemed once, so this fires
 * all of them concurrently (one real redemption each) rather than looping,
 * unlike browse.mjs/checkout_qr's repeatable scenarios. See
 * scripts/seed-loadtest-fixtures.js's own header comment for why this is
 * scoped smaller than the read-only tests.
 */
import fs from 'fs';

const BASE = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'https://locals-choice-backend.vercel.app';
const PIN_TOKEN = process.env.PIN_TOKEN;
if (!PIN_TOKEN) { console.error('PIN_TOKEN env var required'); process.exit(1); }

const FIXTURES = JSON.parse(fs.readFileSync(new URL('../scripts/.loadtest-fixtures.json', import.meta.url), 'utf8'));
const targets = FIXTURES.redeemTargets;

async function redeemOne(giftIdPublic) {
  const start = performance.now();
  try {
    const res = await fetch(`${BASE}/api/lg/scan/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `loadtest-${giftIdPublic}`, Authorization: `Bearer ${PIN_TOKEN}` },
      body: JSON.stringify({ scan_token: FIXTURES.scanToken, gift_id_public: giftIdPublic, amount_cents: 2500 }),
    });
    const ms = performance.now() - start;
    return { ok: res.status === 200, status: res.status, ms };
  } catch (err) {
    return { ok: false, status: 'network_error', ms: performance.now() - start };
  }
}

async function main() {
  console.log(`\n▶ Real redemption batch — ${targets.length} concurrent, distinct, one-shot redemptions\n`);
  const results = await Promise.all(targets.map((id) => redeemOne(id)));
  const ok = results.filter((r) => r.ok).length;
  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  console.log(`  ${ok}/${targets.length} succeeded (200)`);
  console.log(`  avg=${avg.toFixed(1)}ms p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${latencies[latencies.length - 1].toFixed(1)}ms`);
  const failed = results.filter((r) => !r.ok);
  if (failed.length) console.log('  Failures:', failed.map((f) => f.status));

  fs.writeFileSync(new URL('./results/redeem_batch.json', import.meta.url), JSON.stringify({ total: targets.length, succeeded: ok, avg, p50, p95, results }, null, 2));
  console.log('\n  Saved: loadtest/results/redeem_batch.json\n');
}

main();
