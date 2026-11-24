// k6 scenario: Discover / search / filter — the real public browse path a
// customer hits before ever checking out. Read-only, safe to run at any
// concurrency against production. Run per-tier via VUS env var, e.g.:
//   k6 run -e VUS=50  -e DURATION=30s loadtest/browse.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'https://locals-choice-backend.vercel.app';
const VUS = parseInt(__ENV.VUS || '50', 10);
const DURATION = __ENV.DURATION || '30s';

const discoverTrend = new Trend('discover_duration', true);
const searchTrend = new Trend('search_duration', true);
const filterTrend = new Trend('filter_duration', true);
const placesTrend = new Trend('places_duration', true);
const errorRate = new Rate('errors');

export const options = {
  scenarios: {
    browse: {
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
  let res = http.get(`${BASE}/api/lg/gifts?limit=20`, { tags: { name: 'discover' } });
  discoverTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'discover 200': (r) => r.status === 200 });

  res = http.get(`${BASE}/api/lg/gifts?search=gift&limit=10`, { tags: { name: 'search' } });
  searchTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'search 200': (r) => r.status === 200 });

  res = http.get(`${BASE}/api/lg/gifts?category=eat_drink&limit=10`, { tags: { name: 'filter' } });
  filterTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'filter 200': (r) => r.status === 200 });

  res = http.get(`${BASE}/api/lg/places?limit=20`, { tags: { name: 'places' } });
  placesTrend.add(res.timings.duration);
  errorRate.add(res.status !== 200);
  check(res, { 'places 200': (r) => r.status === 200 });

  sleep(1);
}
