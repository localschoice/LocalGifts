/**
 * #3 (client 24 Nov 2026): Store Page logo with Admin approval / override (migration 239). Only an approved logo is public; a new upload
 * never replaces the live logo before approval; reject needs a reason; Admin can set / replace / remove directly; every step is audited.
 * Run: node --test --experimental-test-module-mocks __tests__/businessLogo.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const logo = await import('../services/business.logo.service.js');

const LOC = 'loc-logo-1';
beforeEach(() => {
  db.reset();
  db.seed('locations', [{ id: LOC, partner_id: 'p-1', name: 'Bistro Noor', active: true, logo_url: null, logo_pending_url: null, logo_status: 'none', logo_review_note: null, logo_reviewed_at: null, logo_submitted_at: null }]);
});
const row = () => db.rows('locations').find((r) => r.id === LOC);
const audits = () => db.rows('audit_events').map((a) => a.action);

test('upload -> pending, nothing public until Admin approves; approve makes it live', async () => {
  const { state } = await logo.submitLogo(LOC, 'https://x/location-images/loc-logo-1/a.png', { actorId: 'u-1' });
  assert.equal(state.status, 'pending');
  assert.equal(state.logo_url, null);
  assert.equal(await logo.publicLogoUrl(LOC), null);
  const r = await logo.reviewLogo(LOC, { decision: 'approve' }, { adminId: 'adm-1' });
  assert.deepEqual([r.state.status, r.state.logo_url, r.state.pending_url], ['approved', 'https://x/location-images/loc-logo-1/a.png', null]);
  assert.equal(await logo.publicLogoUrl(LOC), 'https://x/location-images/loc-logo-1/a.png');
  assert.deepEqual(audits(), ['logo_submitted', 'logo_approved']);
});

test('a new upload keeps the live logo visible until it is approved; approving reports the replaced file', async () => {
  Object.assign(row(), { logo_url: 'old.png', logo_status: 'approved' });
  await logo.submitLogo(LOC, 'new.png', { actorId: 'u-1' });
  assert.equal(await logo.publicLogoUrl(LOC), 'old.png');
  const r = await logo.reviewLogo(LOC, { decision: 'approve' }, { adminId: 'adm-1' });
  assert.equal(r.replacedLiveUrl, 'old.png');
  assert.equal(await logo.publicLogoUrl(LOC), 'new.png');
});

test('reject needs a reason, keeps the live logo, shows the reason to the business', async () => {
  Object.assign(row(), { logo_url: 'old.png', logo_status: 'approved' });
  await logo.submitLogo(LOC, 'bad.png', { actorId: 'u-1' });
  await assert.rejects(logo.reviewLogo(LOC, { decision: 'reject', note: '  ' }, { adminId: 'adm-1' }), (e) => e.code === 'note_required' && e.status === 400);
  const r = await logo.reviewLogo(LOC, { decision: 'reject', note: 'Te onscherp' }, { adminId: 'adm-1' });
  assert.deepEqual([r.state.status, r.state.review_note, r.state.logo_url, r.state.pending_url, r.rejectedUrl], ['rejected', 'Te onscherp', 'old.png', null, 'bad.png']);
  assert.equal(await logo.publicLogoUrl(LOC), 'old.png');
});

test('review without a pending upload = 409; unknown decision = 400', async () => {
  await assert.rejects(logo.reviewLogo(LOC, { decision: 'approve' }, { adminId: 'a' }), (e) => e.status === 409);
  await logo.submitLogo(LOC, 'a.png', { actorId: 'u-1' });
  await assert.rejects(logo.reviewLogo(LOC, { decision: 'maybe' }, { adminId: 'a' }), (e) => e.status === 400);
});

test('Admin override sets the live logo directly (clearing a pending upload) and can remove it', async () => {
  await logo.submitLogo(LOC, 'pending.png', { actorId: 'u-1' });
  const set = await logo.adminSetLogo(LOC, 'admin.png', { adminId: 'adm-1' });
  assert.deepEqual([set.state.status, set.state.logo_url, set.state.pending_url], ['approved', 'admin.png', null]);
  assert.ok(set.replacedUrls.includes('pending.png'));
  const rem = await logo.adminSetLogo(LOC, null, { adminId: 'adm-1' });
  assert.deepEqual([rem.state.status, rem.state.logo_url], ['none', null]);
  assert.equal(await logo.publicLogoUrl(LOC), null);
  assert.deepEqual(audits(), ['logo_submitted', 'logo_set_by_admin', 'logo_removed']);
});

test('the business can withdraw its pending upload or remove the live logo', async () => {
  Object.assign(row(), { logo_url: 'live.png', logo_status: 'approved' });
  await logo.submitLogo(LOC, 'p.png', { actorId: 'u-1' });
  const w = await logo.removeLogo(LOC, 'pending', { actorId: 'u-1' });
  assert.deepEqual([w.state.status, w.state.logo_url, w.removedUrl], ['approved', 'live.png', 'p.png']);
  const l = await logo.removeLogo(LOC, 'live', { actorId: 'u-1' });
  assert.deepEqual([l.state.status, l.state.logo_url], ['none', null]);
  await assert.rejects(logo.removeLogo(LOC, 'live', { actorId: 'u-1' }), (e) => e.status === 409);
});

test('Admin queue lists pending logos only, oldest first', async () => {
  db.seed('locations', [{ id: 'loc-2', partner_id: 'p-2', name: 'Cafe B', logo_status: 'pending', logo_pending_url: 'b.png', logo_submitted_at: '2026-11-20T10:00:00Z' }]);
  await logo.submitLogo(LOC, 'a.png', { actorId: 'u-1' });
  const q = await logo.listPendingLogos();
  assert.equal(q.available, true);
  assert.deepEqual(q.items.map((i) => i.location_id), ['loc-2', LOC]);
});

test('unknown location = 404', async () => {
  await assert.rejects(logo.getLogo('nope'), (e) => e.status === 404);
});
