// k6 scenario: REAL redemption (mutating — each target gift instance can
// only be redeemed once). Deliberately scoped smaller than the other
// tests: 30 distinct pre-seeded [SMOKE TEST] gift instances, run once as
// `shared-iterations` (each of the 30 targets consumed exactly once,
// spread across the requested VUs) — see loadtest/README for why this
// can't be scaled to 500 the same way a read-only endpoint can.
//   k6 run -e VUS=30 loadtest/redeem.js
import http from 'k6/http';
import { check } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { SharedArray } from 'k6/data';

const BASE = __ENV.BASE_URL || 'https://locals-choice-backend.vercel.app';
const SCAN_TOKEN = __ENV.SCAN_TOKEN;
const PIN_TOKEN = __ENV.PIN_TOKEN; // Redeem PIN session token, exchanged once via POST /api/lg/redeem-pin/verify
const VUS = parseInt(__ENV.VUS || '30', 10);

const targets = new SharedArray('redeem-targets', () => JSON.parse(__ENV.REDEEM_TARGETS_JSON));

const redeemTrend = new Trend('redeem_duration', true);
const errorRate = new Rate('errors');

export const options = {
  scenarios: {
    redeem: {
      executor: 'shared-iterations',
      vus: Math.min(VUS, targets.length),
      iterations: targets.length,
      maxDuration: '60s',
    },
  },
};

export default function () {
  const giftIdPublic = targets[__ITER % targets.length];
  const res = http.post(
    `${BASE}/api/lg/scan/redeem`,
    JSON.stringify({ scan_token: SCAN_TOKEN, gift_id_public: giftIdPublic, amount_cents: 2500 }),
    { headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `loadtest-${giftIdPublic}`, Authorization: `Bearer ${PIN_TOKEN}` }, tags: { name: 'redeem' } },
  );
  redeemTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'redeem 200': (r) => r.status === 200 });
}
