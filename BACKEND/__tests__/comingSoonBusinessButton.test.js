/**
 * Coming Soon "For businesses" button switch (client, 28 Dec 2026): hidden by default, one boolean in site_settings, audited on change,
 * reported on the public website-phase endpoint next to the phase.
 * Run: node --test --experimental-test-module-mocks __tests__/comingSoonBusinessButton.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';

let rows = [];
const audits = [];
class Q {
  constructor() { this.f = []; this.op = 'select'; }
  select() { return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  upsert(row) { this.op = 'upsert'; this.row = row; return this; }
  single() { return this; }
  maybeSingle() { return this; }
  then(res, rej) {
    if (this.op === 'upsert') {
      const ex = rows.find((r) => r.key === this.row.key);
      const row = ex ? Object.assign(ex, this.row, { updated_at: 'now' }) : { ...this.row, updated_at: 'now' };
      if (!ex) rows.push(row);
      return Promise.resolve({ data: row, error: null }).then(res, rej);
    }
    return Promise.resolve({ data: rows.find((r) => this.f.every((fn) => fn(r))) ?? null, error: null }).then(res, rej);
  }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: () => new Q() } });
mock.module('../services/adminGive.audit.service.js', { namedExports: { logGiveAdminAuditEvent: async (e) => { audits.push(e); } } });

const svc = await import('../services/websitePhase.service.js');
const ctrl = await import('../controllers/websitePhase.controller.js');

beforeEach(() => { rows = []; audits.length = 0; });

const res = () => { const r = { headers: {} }; r.set = (k, v) => { r.headers[k] = v; return r; }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };

test('hidden by default (no row)', async () => {
  assert.equal((await svc.getComingSoonBusinessButton()).show, false);
});

test('anything other than true counts as hidden', async () => {
  rows.push({ key: 'coming_soon_business_button', value: 'true' });
  assert.equal((await svc.getComingSoonBusinessButton()).show, false);
});

test('switch on and off, audited once per real change', async () => {
  const on = await svc.setComingSoonBusinessButton({ show: true, admin: { email: 'a@example.com', sub: 'u1' } });
  assert.equal(on.ok, true); assert.equal(on.show, true); assert.equal(on.updated_by, 'a@example.com');
  const again = await svc.setComingSoonBusinessButton({ show: true, admin: { sub: 'u1' } });
  assert.equal(again.show, true);
  assert.equal(audits.length, 1);
  assert.deepEqual(audits[0].metadata, { from: false, to: true });
  const off = await svc.setComingSoonBusinessButton({ show: false, admin: { sub: 'u1' } });
  assert.equal(off.show, false);
  assert.equal(audits.length, 2);
});

test('refuses a non-boolean value', async () => {
  const r = await svc.setComingSoonBusinessButton({ show: 'yes' });
  assert.deepEqual(r, { ok: false, status: 400, error: 'invalid_value' });
  assert.equal(rows.length, 0);
});

// The contact details (client brief 31 Dec 2026) ride along; no row means the defaults.
const { DEFAULT_SITE_CONTACT } = await import('../lib/siteContact.js');
const DEFAULT_CONTACT = { ...DEFAULT_SITE_CONTACT };

test('public endpoint reports the phase and the button', async () => {
  let r = res();
  await ctrl.getPublicWebsitePhase({}, r, (e) => { throw e; });
  assert.deepEqual(r.body, { phase: 'PRE_LAUNCH', coming_soon_business_button: false, contact: DEFAULT_CONTACT });
  rows.push({ key: 'coming_soon_business_button', value: true });
  r = res();
  await ctrl.getPublicWebsitePhase({}, r, (e) => { throw e; });
  assert.deepEqual(r.body, { phase: 'PRE_LAUNCH', coming_soon_business_button: true, contact: DEFAULT_CONTACT });
});

test('admin PUT returns 400 for a bad body and 200 for a boolean', async () => {
  let r = res();
  await ctrl.putAdminComingSoonBusinessButton({ body: {}, admin: {} }, r, (e) => { throw e; });
  assert.equal(r.code, 400);
  r = res();
  await ctrl.putAdminComingSoonBusinessButton({ body: { show: true }, admin: { email: 'a@example.com' } }, r, (e) => { throw e; });
  assert.equal(r.code, 200); assert.equal(r.body.show, true);
});
