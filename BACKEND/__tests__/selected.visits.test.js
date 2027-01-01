/**
 * Selected · Haarlem 30 · visits to the personal page (client, 1 Jan 2027, migration 282): the page's visit signal, one visit per
 * tab, inactive links, the totals per business in the Admin list (real and test apart, staff access), visits on the follow-up card,
 * test-data deletion. In-memory stand-in for migrations 277-282.
 * Run: node --test --experimental-test-module-mocks __tests__/selected.visits.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
process.env.SELECTED_ORIGIN = 'https://business.example.test';
process.env.JWT_SECRET ??= 'test-secret';

const fake = await import('./helpers/selectedFakeDb.js');
const { db, reset } = fake;
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: fake.from, rpc: fake.rpc } });
mock.module('../services/rateLimit.service.js', { namedExports: { checkRateLimit: async () => ({ locked: false }), recordFailure: async () => {}, recordSuccess: async () => {} } });
mock.module('../lib/email.js', { namedExports: { sendLgSelectedReplyEmail: fake.sendMail, sendSelectedInvitationEmail: fake.sendInvitation } });

const svc = await import('../services/lg.selected.service.js');
const mail = await import('../services/lg.selected.mail.service.js');
const fu = await import('../services/lg.selected.followup.service.js');
const visits = await import('../services/lg.selected.visits.service.js');
const { defaultMailValues } = await import('../lib/selected/mailFields.js');
const content = await import('../services/siteContent.service.js');

beforeEach(() => { reset(); content.clearSiteContentCache(); });
const admin = { email: 'staff@example.com', sub: fake.MANAGER_ID };
const ALL = { all: true };
const SLUG = '01-toujours';
const K1 = 'tab-visit-key-000001';
const K2 = 'tab-visit-key-000002';
const visit = (token, key = K1, body = { kind: 'visit' }) => svc.submitForToken(token, { requestId: key, body });

async function issue(slug = SLUG, isTest = false) {
  const r = await svc.issueInvitation({ slug, days: 60, isTest, admin, access: ALL, replace: true });
  return r.url.match(/selected\/([A-Za-z0-9_-]{43})/)[1];
}

test('the visit signal counts one visit per tab; a reload only moves the last visit', async () => {
  const token = await issue();
  assert.deepEqual(await visit(token), { status: 200, body: { ok: true } });
  assert.equal(db.visits.length, 1);
  const first = db.visits[0].last_at;
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await visit(token)).status, 200);
  assert.equal(db.visits.length, 1, 'same tab again is the same visit');
  assert.ok(db.visits[0].last_at > first);
  await visit(token, K2);
  assert.equal(db.visits.length, 2, 'another tab is a new visit');
  assert.equal(db.resp.length, 0, 'a visit is never a reply');
  assert.equal(db.outbox.length, 0, 'and sends no notification');
});

test('visit signal: bad shapes and inactive links are refused, nothing recorded', async () => {
  const token = await issue();
  assert.equal((await visit(token, K1, { kind: 'visit', name: 'x' })).status, 400);
  assert.equal((await visit(token, 'short')).status, 400, 'a missing or short visit key is refused');
  assert.equal((await visit('A'.repeat(43))).status, 410, 'unknown link');
  await svc.revokeInvitation({ id: db.inv[0].id, admin, access: ALL });
  assert.equal((await visit(token)).status, 410, 'revoked link');
  assert.equal(db.visits.length, 0);
});

test('visit signal: database not ready yet is quiet for the visitor', async () => {
  const token = await issue();
  db.failRpc = true;
  assert.deepEqual(await visit(token), { status: 200, body: { ok: true } });
  db.failRpc = false;
});

test('hourly cap: at most 30 new visits per link', async () => {
  const token = await issue();
  for (let i = 0; i < 32; i += 1) await visit(token, `tab-visit-key-${String(i).padStart(6, '0')}`);
  assert.equal(db.visits.length, 30);
});

test('Admin list: first, last and total visits per business over all its links, test links apart', async () => {
  const old = await issue();
  await visit(old, K1);
  const token = await issue(); // replaces the first link; its visits still count for the business
  await visit(token, K1);
  await visit(token, K2);
  const other = await issue('02-hofje-zonder-zorgen', true);
  await visit(other, K1);
  const all = await visits.visitOverview();
  assert.equal(all[SLUG].real.count, 3);
  assert.equal(all[SLUG].test.count, 0);
  assert.ok(all[SLUG].real.first_at <= all[SLUG].real.last_at);
  assert.equal(all[SLUG].real.first_at, db.visits[0].first_at);
  assert.equal(all['02-hofje-zonder-zorgen'].test.count, 1);
  assert.equal(all['02-hofje-zonder-zorgen'].real.count, 0);
  const mine = await visits.visitOverview({ canSee: (slug) => slug === '02-hofje-zonder-zorgen' });
  assert.deepEqual(Object.keys(mine), ['02-hofje-zonder-zorgen'], 'staff see only their assigned businesses');
});

test('deleting test data removes test visits', async () => {
  const token = await issue(SLUG, true);
  await visit(token);
  await svc.deleteTestData({ access: ALL });
  assert.equal(db.visits.length, 0);
});

test('follow-up card shows visits to the current link only', async () => {
  const saved = await mail.saveMail({ slug: SLUG, version: 0, values: { ...defaultMailValues(SLUG), to: 'eigenaar@example.com' }, admin, access: ALL });
  await mail.sendMail({ slug: SLUG, version: saved.mail.version, admin, access: ALL });
  const token = db.invites.at(-1).html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)[1];
  let state = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.deepEqual(state.link.visits, { count: 0, first_at: null, last_at: null });
  await visit(token);
  state = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(state.link.visits.count, 1);
});
