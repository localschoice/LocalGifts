/**
 * Give Home V15 occasion pages (migration 229): Christmas countdown (Amsterdam), Admin validation and the hidden-Gift reasons.
 * No database. Run: node --test --experimental-test-module-mocks __tests__/occasionPages.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => ({}) } });
const svc = await import('../services/lg.occasionPages.service.js');

test('Christmas countdown: Dec 24 = 1, Dec 25 = 0 (Vandaag), Dec 26 counts to next year, never negative', () => {
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-12-24T12:00:00+01:00')), 1);
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-12-25T00:05:00+01:00')), 0);
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-12-25T23:55:00+01:00')), 0);
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-12-26T00:01:00+01:00')), 364);
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-11-18T09:00:00+01:00')), 37);
});

test('countdown follows Amsterdam, not UTC: 24 Dec 23:30 UTC is already 25 Dec in Amsterdam', () => {
  assert.equal(svc.countdownDays('annual:12-25', new Date('2026-12-24T23:30:00Z')), 0);
});

test('no rule / invalid rule = no countdown (Birthday, Thank You)', () => {
  assert.equal(svc.countdownDays(null), null);
  assert.equal(svc.countdownDays('annual:13-40'), null);
  assert.equal(svc.countdownDays('christmas'), null);
});

test('leap-day rule never goes negative', () => {
  const d = svc.countdownDays('annual:02-29', new Date('2027-03-01T12:00:00+01:00'));
  assert.ok(d > 0);
});

const ok = { key: 'moederdag', title_nl: 'Moederdagcadeaus', title_en: "Mother's Day gifts", tile_label_nl: 'Moederdag', tile_label_en: "Mother's Day", tile_image_url: '/give-home/occ-birthday.jpg' };

test('create: valid body passes; required fields, key format and media are checked', () => {
  assert.deepEqual(svc.validateOccasionPage(ok).errors, undefined);
  const r = svc.validateOccasionPage({ ...ok, key: 'Moeder Dag!', title_nl: ' ', tile_image_url: 'javascript:alert(1)' });
  assert.equal(r.errors.key, 'invalid_key');
  assert.equal(r.errors.title_nl, 'required');
  assert.equal(r.errors.tile_image_url, 'invalid_media');
  assert.equal(svc.validateOccasionPage({ ...ok, tile_image_url: undefined }).errors.tile_image_url, 'required');
  assert.equal(svc.validateOccasionPage({ ...ok, banner_image_url: 'ftp://x/y.jpg' }).errors.banner_image_url, 'invalid_media');
  assert.equal(svc.validateOccasionPage({ ...ok, countdown_rule: 'annual:5-1' }).errors.countdown_rule, 'invalid_rule');
  assert.equal(svc.validateOccasionPage({ ...ok, banner_image_url: 'https://x.supabase.co/storage/v1/object/public/a/b.jpg' }).errors, undefined);
});

test('update: the key is immutable; partial updates validate only what is sent', () => {
  const existing = { key: 'kerst' };
  assert.equal(svc.validateOccasionPage({ key: 'xmas' }, { existing }).errors.key, 'key_immutable');
  const r = svc.validateOccasionPage({ active: false, display_order: 5 }, { existing });
  assert.deepEqual(r.value, { active: false, display_order: 5 });
  assert.equal(svc.validateOccasionPage({ title_en: '' }, { existing }).errors.title_en, 'required');
});

const live = { id: 'g1', status: 'published', type: 'offer', availability_state: 'live', end_date: null, quantity_limit: null, quantity_sold: 0, location: { active: true, availability_state: 'live', partner: { onboarding_status: 'live', active: true } } };

test('hidden reasons: eligible = null; draft / paused / ended / sold out / business inactive / not classified', () => {
  assert.equal(svc.hiddenReason(live, new Set(['g1'])), null);
  assert.equal(svc.hiddenReason({ ...live, status: 'draft' }, new Set()), 'draft');
  assert.equal(svc.hiddenReason({ ...live, status: 'paused' }, new Set()), 'paused');
  assert.equal(svc.hiddenReason({ ...live, end_date: '2020-01-01' }, new Set()), 'ended');
  assert.equal(svc.hiddenReason({ ...live, quantity_limit: 5, quantity_sold: 5 }, new Set()), 'sold_out');
  assert.equal(svc.hiddenReason({ ...live, location: { ...live.location, active: false } }, new Set()), 'business_inactive');
  assert.equal(svc.hiddenReason(live, new Set()), 'not_classified');
  assert.equal(svc.hiddenReason(null, new Set()), 'deleted');
});
