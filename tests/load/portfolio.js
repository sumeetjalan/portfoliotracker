// k6 load test for the Portfolio Tracker API.
//   k6 run -e PROFILE=smoke    load/portfolio.js      # 1 VU, sanity check
//   k6 run -e PROFILE=baseline load/portfolio.js      # ramp 10 -> 25 -> 50 -> 100 VUs
//   k6 run -e PROFILE=spike    load/portfolio.js      # sudden jump to 100 VUs
//   k6 run -e PROFILE=soak     load/portfolio.js      # 30 VUs for 30 min
// Env: BASE_URL (default http://localhost:4100), STAGE_SCALE (multiplies stage durations, e.g. 0.2 for a quick run),
//      USERS (accounts created in setup, default 50). The API's rate limits must be raised for single-IP load
//      (RATE_LIMIT_PER_MIN=1000000), or you'll measure the limiter instead of the app.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:4100';
const PROFILE = __ENV.PROFILE || 'smoke';
const SCALE = Number(__ENV.STAGE_SCALE || 1);
const USERS = Number(__ENV.USERS || (PROFILE === 'smoke' ? 3 : 50));
const SYMBOLS = ['TCS', 'INFY', 'ITC'];

const s = (sec) => `${Math.max(1, Math.round(sec * SCALE))}s`;
const ramp = (steps) => steps.flatMap(([target, rampSec, holdSec]) => [{ duration: s(rampSec), target }, { duration: s(holdSec), target }]);

const PROFILES = {
  smoke: { executor: 'constant-vus', vus: 1, duration: '20s' },
  baseline: { executor: 'ramping-vus', startVUs: 0, stages: [...ramp([[10, 30, 60], [25, 30, 60], [50, 30, 60], [100, 30, 60]]), { duration: s(30), target: 0 }] },
  spike: { executor: 'ramping-vus', startVUs: 5, stages: [{ duration: s(30), target: 5 }, { duration: s(10), target: 100 }, { duration: s(60), target: 100 }, { duration: s(10), target: 5 }, { duration: s(30), target: 5 }] },
  soak: { executor: 'constant-vus', vus: 30, duration: s(30 * 60) },
};

export const options = {
  scenarios: { [PROFILE]: PROFILES[PROFILE] },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:read}': ['p(95)<500', 'p(99)<1500'],
    'http_req_duration{kind:write}': ['p(95)<800'],
    checks: ['rate>0.99'],
  },
};

const json = { 'Content-Type': 'application/json' };
const authHeaders = (t) => ({ ...json, Authorization: `Bearer ${t}` });

export function setup() {
  const run = Date.now();
  const users = [];
  for (let i = 0; i < USERS; i++) {
    const creds = { email: `load_${run}_${i}@example.com`, password: 'password123' };
    const res = http.post(`${BASE}/api/auth/register`, JSON.stringify(creds), { headers: json, tags: { name: 'setup register' } });
    if (res.status !== 201) throw new Error(`setup register failed: ${res.status} ${res.body}`);
    const token = res.json('accessToken');
    for (const symbol of SYMBOLS) {
      http.post(`${BASE}/api/holdings`, JSON.stringify({ symbol, quantity: 10, avgPrice: 100 }), { headers: authHeaders(token), tags: { name: 'setup holding' } });
    }
    users.push({ ...creds, token });
  }
  return { users };
}

// GET with one transparent re-login if the 15-minute access token expired (matters for soak runs).
function get(user, path, name) {
  let res = http.get(`${BASE}${path}`, { headers: authHeaders(user.token), tags: { name, kind: 'read' } });
  if (res.status === 401) {
    const login = http.post(`${BASE}/api/auth/login`, JSON.stringify({ email: user.email, password: user.password }), { headers: json, tags: { name: 'POST /api/auth/login', kind: 'write' } });
    user.token = login.json('accessToken');
    res = http.get(`${BASE}${path}`, { headers: authHeaders(user.token), tags: { name, kind: 'read' } });
  }
  return res;
}

export default function (data) {
  const user = { ...data.users[(__VU - 1) % data.users.length] };
  const roll = Math.random();

  if (roll < 0.6) {
    // Dashboard: holdings table + metrics
    const a = get(user, '/api/holdings', 'GET /api/holdings');
    const b = get(user, '/api/stocks/metrics', 'GET /api/stocks/metrics');
    check(a, { 'holdings 200': (r) => r.status === 200 });
    check(b, { 'metrics 200': (r) => r.status === 200 && r.json('items').length > 0 });
  } else if (roll < 0.9) {
    // Stock detail: metrics + news
    const sym = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
    check(get(user, `/api/stocks/${sym}/metrics`, 'GET /api/stocks/:symbol/metrics'), { 'detail 200': (r) => r.status === 200 });
    check(get(user, `/api/stocks/${sym}/news`, 'GET /api/stocks/:symbol/news'), { 'news 200': (r) => r.status === 200 });
  } else if (roll < 0.97) {
    check(get(user, '/api/companies/search?q=in', 'GET /api/companies/search'), { 'search 200': (r) => r.status === 200 });
  } else {
    // Write path: add then remove a holding (409/404 tolerated when VUs share an account)
    const add = http.post(`${BASE}/api/holdings`, JSON.stringify({ symbol: 'RELIANCE', quantity: 1, avgPrice: 1 }), { headers: authHeaders(user.token), tags: { name: 'POST /api/holdings', kind: 'write' } });
    check(add, { 'add 201/409': (r) => r.status === 201 || r.status === 409 });
    if (add.status === 201) {
      const del = http.del(`${BASE}/api/holdings/${add.json('_id')}`, null, { headers: authHeaders(user.token), tags: { name: 'DELETE /api/holdings/:id', kind: 'write' } });
      check(del, { 'delete 204/404': (r) => r.status === 204 || r.status === 404 });
    }
  }
  sleep(1 + Math.random() * 2); // think time
}
