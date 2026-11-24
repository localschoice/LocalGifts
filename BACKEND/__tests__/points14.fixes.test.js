/**
 * Points 1-4 mapping fixes (10 Nov): a business that is not LIVE sells nothing; an older Gift's code is not handed out once the Gift is
 * unusable; "Laat ze zelf kiezen" returns Value Gifts only.
 * Run: node --test --experimental-test-module-mocks __tests__/points14.fixes.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { consumerAvailability } = await import('../lib/availability.js');
const { exposableGiftIdPublic } = await import('../services/lg.voucher.service.js');
const { evaluatePreferences } = await import('../services/lg.give3.service.js');
const { getPurchasableGift } = await import('../services/lg.checkout.service.js');
const { getLgLocationPage } = await import('../services/lg.public.service.js');

beforeEach(() => { db.reset(); seedBusiness(); });
const partner = () => db.rows('partners').find((p) => p.id === IDS.partner);

// ─── Business must be LIVE ──────────────────────────────────────────────────

test('availability: a partner that is not LIVE stops sales; an Admin-managed location (no partner) is unaffected', () => {
  const gift = { status: 'published' };
  const loc = (p) => ({ active: true, partner_id: 'p', partner: p });
  assert.equal(consumerAvailability({ gift, location: loc({ onboarding_status: 'live', active: true }) }).state, 'live');
  for (const status of ['draft', 'in_review', 'approved_awaiting_payment', 'paid_awaiting_activation', 'rejected']) {
    assert.deepEqual(consumerAvailability({ gift, location: loc({ onboarding_status: status, active: true }) }), { state: 'stopped_for_sale', reason: 'business_not_live' }, status);
  }
  assert.equal(consumerAvailability({ gift, location: loc({ onboarding_status: 'live', active: false }) }).reason, 'business_not_live', 'switched off by Admin');
  assert.equal(consumerAvailability({ gift, location: loc(null) }).reason, 'business_not_live', 'partner row missing: fail closed');
  assert.equal(consumerAvailability({ gift, location: { active: true, partner_id: null } }).state, 'live', 'Admin-managed location');
  assert.throws(() => consumerAvailability({ gift, location: { active: true, partner_id: 'p' } }), /partner was not selected/, 'a query that forgot the partner fails loudly');
});

test('checkout: a Gift of a business that is not LIVE cannot be bought', async () => {
  assert.ok(await getPurchasableGift(IDS.gift), 'LIVE business: purchasable');
  partner().onboarding_status = 'paid_awaiting_activation';
  assert.equal(await getPurchasableGift(IDS.gift), null);
});

test('Store Page: still reachable for voucher holders, but lists no Gifts while the business is not LIVE', async () => {
  for (const g of db.rows('gifts')) g.is_flexible_value = false; // the shared seed leaves this column out
  assert.ok((await getLgLocationPage(IDS.location)).gifts.length > 0);
  partner().onboarding_status = 'in_review';
  const page = await getLgLocationPage(IDS.location);
  assert.ok(page, 'page still found');
  assert.equal(page.gifts.length, 0);
});

// ─── Older Gifts: the public id is the code ─────────────────────────────────

test('exposableGiftIdPublic: an older Gift (no gift_code) shows its id only while usable; newer Gifts always', () => {
  assert.equal(exposableGiftIdPublic({ gift_id_public: 'LG-OLD1' }, true), 'LG-OLD1');
  assert.equal(exposableGiftIdPublic({ gift_id_public: 'LG-OLD1' }, false), null, 'refunded / locked / used older Gift');
  assert.equal(exposableGiftIdPublic({ gift_id_public: 'LG-NEW1', gift_code: 'ABCDEFGH' }, false), 'LG-NEW1', 'newer Gift: the id is only a reference');
  assert.equal(exposableGiftIdPublic(null, true), null);
});

// ─── Laat ze zelf kiezen ────────────────────────────────────────────────────

test('"Laat ze zelf kiezen" (key value) matches Value Gifts by type, never an Offer', () => {
  const query = { preferenceKeys: new Set(['value']) };
  assert.equal(evaluatePreferences({ gift_type: 'value', interestKeys: new Set() }, query).ok, true, 'untagged Value Gift');
  assert.equal(evaluatePreferences({ gift_type: 'offer', interestKeys: new Set(['value']) }, query).ok, false, 'Offer tagged with the chip');
  // other chips still use the Admin-assigned interests, OR between chips
  const both = { preferenceKeys: new Set(['value', 'food']) };
  assert.equal(evaluatePreferences({ gift_type: 'offer', interestKeys: new Set(['food']) }, both).ok, true);
  assert.equal(evaluatePreferences({ gift_type: 'offer', interestKeys: new Set() }, both).ok, false);
  assert.equal(evaluatePreferences({ gift_type: 'offer', interestKeys: new Set() }, { preferenceKeys: new Set() }).ok, true, 'no chip = everything');
});
