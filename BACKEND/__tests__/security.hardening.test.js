/**
 * Security hardening (2026-11-10): CORS origins, security headers, login lockout, Admin scope on the server, and the atomic
 * redemption + ledger write (migration 210).
 * Run: node --test --experimental-test-module-mocks __tests__/security.hardening.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { isAllowedOrigin, securityHeaders, SECURITY_HEADERS } = await import('../lib/httpSecurity.js');
const { requireAdmin, isAllowedForScope } = await import('../middleware/requireAdmin.js');
const { clearAdminActiveCache } = await import('../services/admin.service.js');
const { computeCooldownSeconds } = await import('../services/rateLimit.service.js');
const { checkLogin, recordLoginFailure, recordLoginSuccess } = await import('../services/loginThrottle.service.js');
const { redeemGiftInstance } = await import('../services/lg.scan.service.js');

const redeem = (credential, amount_cents) => redeemGiftInstance({ gift_id_public: credential, amount_cents, locationId: IDS.location, device: 'test' });
const successes = (id) => db.rows('gift_redemptions').filter((r) => r.gift_instance_id === id && r.result === 'success');
const instance = (id) => db.rows('gift_instances').find((i) => i.id === id);

function fakeRes() {
  return {
    statusCode: 200, body: undefined, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    set(k, v) { if (typeof k === 'object') Object.assign(this.headers, k); else this.headers[k] = v; return this; },
  };
}

beforeEach(() => { db.reset(); seedBusiness(); clearAdminActiveCache(); });

// ─── CORS + headers ─────────────────────────────────────────────────────────

test('CORS: exact localhost origins only, and none at all on production', () => {
  const allowed = ['https://local-gifts.vercel.app'];
  const dev = { allowed, allowLocal: true };
  const prod = { allowed, allowLocal: false };
  for (const o of ['http://localhost:3000', 'http://localhost', 'http://127.0.0.1:3001']) assert.equal(isAllowedOrigin(o, dev), true, o);
  for (const o of ['http://localhost.attacker.com', 'http://localhost:3000.evil.io', 'http://localhostevil.com', 'https://localhost:3000']) {
    assert.equal(isAllowedOrigin(o, dev), false, o);
  }
  assert.equal(isAllowedOrigin('http://localhost:3000', prod), false);
  assert.equal(isAllowedOrigin('https://local-gifts.vercel.app', prod), true);
  assert.equal(isAllowedOrigin('https://evil.example', prod), false);
  assert.equal(isAllowedOrigin(undefined, prod), true); // server-to-server (Mollie webhook, cron) sends no Origin
});

test('security headers are set on every response', () => {
  const res = fakeRes();
  let called = false;
  securityHeaders({}, res, () => { called = true; });
  assert.equal(called, true);
  assert.deepEqual(res.headers, SECURITY_HEADERS);
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
});

// ─── Login lockout ──────────────────────────────────────────────────────────

test('cooldown options: login gets 5 free attempts, the PIN default stays 3', () => {
  assert.equal(computeCooldownSeconds(3), 0);
  assert.equal(computeCooldownSeconds(4), 30);
  const login = { freeAttempts: 5, baseCooldownSeconds: 30, maxCooldownSeconds: 900 };
  assert.equal(computeCooldownSeconds(5, login), 0);
  assert.equal(computeCooldownSeconds(6, login), 30);
  assert.equal(computeCooldownSeconds(7, login), 60);
  assert.equal(computeCooldownSeconds(50, login), 900);
});

test('login: 5 wrong passwords are free, the 6th locks the account; a correct one clears it', async () => {
  for (let i = 0; i < 5; i++) {
    assert.equal((await checkLogin('admin', 'A@x.nl', '1.1.1.1')).locked, false);
    await recordLoginFailure('admin', 'A@x.nl', '1.1.1.1');
  }
  assert.equal((await checkLogin('admin', 'a@x.nl', '2.2.2.2')).locked, false, 'still free after exactly 5');
  await recordLoginFailure('admin', 'a@x.nl', '2.2.2.2');
  const locked = await checkLogin('admin', ' a@X.nl ', '3.3.3.3');
  assert.equal(locked.locked, true, 'locked by account, whatever the IP and email casing');
  assert.ok(locked.retryAfterSeconds > 0 && locked.retryAfterSeconds <= 30);
  assert.equal((await checkLogin('admin', 'other@x.nl', '3.3.3.3')).locked, false, 'another account is unaffected');
  assert.equal((await checkLogin('customer', 'a@x.nl', '3.3.3.3')).locked, false, 'admin and customer buckets are separate');

  await recordLoginSuccess('admin', 'a@x.nl');
  const row = db.rows('verification_rate_limits').find((r) => r.scope === 'login:admin:email:a@x.nl');
  assert.equal(row.failed_count, 0);
});

test('login: one IP trying many accounts is locked after 20 wrong passwords', async () => {
  for (let i = 0; i < 21; i++) await recordLoginFailure('customer', `user${i}@x.nl`, '9.9.9.9');
  assert.equal((await checkLogin('customer', 'fresh@x.nl', '9.9.9.9')).locked, true);
  assert.equal((await checkLogin('customer', 'fresh@x.nl', '8.8.8.8')).locked, false);
});

test('login: the brake fails open when the counter table cannot be read', async () => {
  db.failNext = { verification_rate_limits: { select: { message: 'db down' } } };
  assert.equal((await checkLogin('admin', 'a@x.nl', '1.1.1.1')).locked, false);
});

test('admin login controller: answers 429 once locked, without checking the password', async () => {
  const { login } = await import('../controllers/admin.controller.js');
  for (let i = 0; i < 6; i++) await recordLoginFailure('admin', 'boss@x.nl', '1.1.1.1');
  const res = fakeRes();
  await login({ body: { email: 'boss@x.nl', password: 'whatever' }, ip: '1.1.1.1' }, res);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);
});

// ─── Admin scope on the server ──────────────────────────────────────────────

function adminReq(scopeInToken, path) {
  const token = jwt.sign({ sub: 'adm-1', email: 'a@x.nl', role: 'admin', scope: scopeInToken }, process.env.JWT_SECRET);
  return { headers: { authorization: `Bearer ${token}` }, cookies: {}, path };
}
async function runRequireAdmin(req) {
  const res = fakeRes();
  let passed = false;
  await requireAdmin(req, res, () => { passed = true; });
  return { res, passed };
}

test('scope rule: LG-only accounts are kept out of Locals Choice APIs only', () => {
  assert.equal(isAllowedForScope('all', '/claims'), true);
  assert.equal(isAllowedForScope('lg', '/claims'), false);
  assert.equal(isAllowedForScope('lg', '/claims/123'), false);
  assert.equal(isAllowedForScope('lg', '/passes/1/resend-email'), false);
  assert.equal(isAllowedForScope('lg', '/claimsx'), true, 'prefix match is per path segment');
  for (const p of ['/lg/instances', '/partners/1', '/locations', '/give/overview', '/lg-payouts', '/onboarding/reviews', '/me']) {
    assert.equal(isAllowedForScope('lg', p), true, p);
  }
});

test('requireAdmin: an LG-scoped account gets 403 on an LC API and passes on an LG one', async () => {
  db.seed('admin_users', [{ id: 'adm-1', email: 'a@x.nl', scope: 'lg', disabled_at: null }]);
  const blocked = await runRequireAdmin(adminReq('lg', '/claims'));
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 403);
  assert.equal(blocked.res.body.code, 'scope_forbidden');
  const ok = await runRequireAdmin(adminReq('lg', '/lg/instances'));
  assert.equal(ok.passed, true);
});

test('requireAdmin: the database scope wins over an older token that still says "all"', async () => {
  db.seed('admin_users', [{ id: 'adm-1', email: 'a@x.nl', scope: 'lg', disabled_at: null }]);
  const r = await runRequireAdmin(adminReq('all', '/customers'));
  assert.equal(r.passed, false);
  assert.equal(r.res.statusCode, 403);
});

test('requireAdmin: a full-scope account still reaches everything; a disabled one nothing', async () => {
  db.seed('admin_users', [{ id: 'adm-1', email: 'a@x.nl', scope: 'all', disabled_at: null }]);
  assert.equal((await runRequireAdmin(adminReq('all', '/claims'))).passed, true);
  clearAdminActiveCache();
  db.rows('admin_users')[0].disabled_at = new Date().toISOString();
  const r = await runRequireAdmin(adminReq('all', '/lg/instances'));
  assert.equal(r.passed, false);
  assert.equal(r.res.statusCode, 401);
});

// ─── Redemption + ledger in one transaction ─────────────────────────────────

test('ledger: a redemption goes through lg_commit_redemption and writes exactly one success row', async () => {
  const g = seedInstance();
  const r = await redeem(g.gift_code, 1800);
  assert.equal(r.result, 'success');
  assert.equal(instance(g.id).balance_cents, 3200);
  assert.equal(successes(g.id).length, 1);
  assert.equal(successes(g.id)[0].amount_cents, 1800);
  assert.ok(db.rpcCalls.some((c) => c.name === 'lg_commit_redemption'));
});

test('ledger: if the ledger write fails, the balance does NOT move (no redemption without its ledger row)', async () => {
  const g = seedInstance();
  const statusBefore = instance(g.id).status;
  db.failNext = { gift_redemptions: { insert: { message: 'insert failed' } } };
  await assert.rejects(() => redeem(g.gift_code, 1800));
  assert.equal(instance(g.id).balance_cents, 5000);
  assert.equal(instance(g.id).status, statusBefore);
  assert.equal(successes(g.id).length, 0);
  // and the next attempt works normally
  assert.equal((await redeem(g.gift_code, 1800)).result, 'success');
  assert.equal(instance(g.id).balance_cents, 3200);
});

test('ledger: before migration 210 is applied, the old two-step write still works', async () => {
  const g = seedInstance();
  const realRpc = db.client.rpc;
  db.client.rpc = async (name, args) => {
    if (name === 'lg_commit_redemption') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.lg_commit_redemption' } };
    return realRpc(name, args);
  };
  try {
    const r = await redeem(g.gift_code, 1800);
    assert.equal(r.result, 'success');
    assert.equal(instance(g.id).balance_cents, 3200);
    assert.equal(successes(g.id).length, 1);
    const both = await Promise.all([redeem(g.gift_code, 3200), redeem(g.gift_code, 3200)]);
    assert.equal(both.filter((x) => x.result === 'success').length, 1, 'the fallback keeps the concurrency guard');
    assert.equal(instance(g.id).balance_cents, 0);
  } finally {
    db.client.rpc = realRpc;
  }
});
