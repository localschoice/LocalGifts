/**
 * Client answer 11 (19 Nov 2026): a business deletes its own DRAFT Gifts; never a live Gift, one in review, or one with purchases.
 * Run: node --test --experimental-test-module-mocks __tests__/giftDelete.drafts.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { deleteGift } = await import('../services/business.lg.service.js');
const gift = (id) => db.rows('gifts').find((g) => g.id === id);
const draft = (id, extra = {}) => db.seed('gifts', [{ id, location_id: IDS.location, type: 'offer', title_nl: 'Concept', title_en: 'Draft', status: 'draft', ...extra }]);
const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };

beforeEach(() => { db.reset(); seedBusiness(); });

test('a plain draft is deleted', async () => {
  draft('d1');
  assert.equal(await code(() => deleteGift('d1', IDS.location)), 'ok');
  assert.equal(gift('d1'), undefined);
});

test('a draft in review is not deleted', async () => {
  draft('d2');
  db.seed('gift_review_requests', [{ id: 'r1', gift_id: 'd2', status: 'pending', requested_at: '2026-11-19T10:00:00Z' }]);
  assert.equal(await code(() => deleteGift('d2', IDS.location)), 'in_review');
  assert.ok(gift('d2'));
});

test('a draft whose review asked for changes can be deleted', async () => {
  draft('d3');
  db.seed('gift_review_requests', [{ id: 'r2', gift_id: 'd3', status: 'rejected', requested_at: '2026-11-19T10:00:00Z' }]);
  assert.equal(await code(() => deleteGift('d3', IDS.location)), 'ok');
});

test('a live Gift, a Gift with a purchase, another business\'s Gift and the onboarding Gift are never deleted', async () => {
  assert.equal(await code(() => deleteGift(IDS.gift, IDS.location)), 'not_draft');
  draft('d4'); seedInstance({ gift_template_id: 'd4' });
  assert.equal(await code(() => deleteGift('d4', IDS.location)), 'has_instances');
  draft('d5', { location_id: IDS.foreignLocation });
  assert.equal(await code(() => deleteGift('d5', IDS.location)), 'gift_not_found');
  draft('d6'); db.rows('partners').find((p) => p.id === IDS.partner).onboarding_gift_id = 'd6';
  assert.equal(await code(() => deleteGift('d6', IDS.location)), 'is_onboarding_gift');
  for (const id of [IDS.gift, 'd4', 'd5', 'd6']) assert.ok(gift(id), id);
});
