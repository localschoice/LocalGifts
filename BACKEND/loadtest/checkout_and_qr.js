// k6 scenario: checkout-intent creation (real write, no real Mollie
// payment — stops right after the intent is created, per explicit
// decision not to spam real charges at load) + QR "check" (the read-only
// scan/verify step, the dominant latency contributor in real redemption
// UX). Run per-tier via VUS env var, e.g.:
//   k6 run -e VUS=50 -e DURATION=30s loadtest/checkout_and_qr.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'https://locals-choice-backend.vercel.app';
const VUS = parseInt(__ENV.VUS || '50', 10);
const DURATION = __ENV.DURATION || '30s';
const SCAN_TOKEN = __ENV.SCAN_TOKEN;
const CHECK_GIFT_ID_PUBLIC = __ENV.CHECK_GIFT_ID_PUBLIC;
const CHECKOUT_GIFT_ID = __ENV.CHECKOUT_GIFT_ID;

const checkoutTrend = new Trend('checkout_intent_duration', true);
const qrCheckTrend = new Trend('qr_check_duration', true);
const errorRate = new Rate('errors');

export const options = {
  scenarios: {
    checkout_qr: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '5s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    errors: ['rate<0.05'],
  },
};

export default function () {
  const payload = JSON.stringify({
    gift_id: CHECKOUT_GIFT_ID,
    buyer_email: `loadtest+${__VU}-${__ITER}-${Date.now()}@example.com`,
    buyer_name: '[SMOKE TEST] LoadTest Buyer',
    locale: 'en',
  });
  let res = http.post(`${BASE}/api/lg/checkout/intent`, payload, {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'checkout_intent' },
  });
  checkoutTrend.add(res.timings.duration);
  errorRate.add(res.status !== 201);
  check(res, { 'checkout intent 201': (r) => r.status === 201 });

  res = http.get(`${BASE}/api/lg/scan/location/${SCAN_TOKEN}/gift/${CHECK_GIFT_ID_PUBLIC}`, { tags: { name: 'qr_check' } });
  qrCheckTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'qr check 200': (r) => r.status === 200 });

  sleep(1);
}
