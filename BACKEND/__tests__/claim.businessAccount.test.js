/**
 * #70 (19 Nov 2026): a business account opening a recipient's Gift link never saves that Gift to itself.
 * Run: node --test --experimental-test-module-mocks __tests__/claim.businessAccount.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { claimGiftInstance } = await import('../services/lg.reveal.service.js');
const row = (id) => db.rows('gift_instances').find((i) => i.id === id);

beforeEach(() => { db.reset(); seedBusiness(); });

test('business owner: claim refused, the Gift stays unclaimed', async () => {
  const g = seedInstance({ status: 'delivered', recipient_profile_id: null, secure_token: 'link-owner' });
  db.seed('profile_roles', [{ profile_id: 'owner-1', role: 'partner' }]);
  db.seed('partners', [{ id: 'p-owner', profile_id: 'owner-1', onboarding_status: 'live', active: true }]);
  const out = await claimGiftInstance('link-owner', 'owner-1', 'owner@test.invalid');
  assert.equal(out.outcome, 'business_account');
  assert.equal(row(g.id).recipient_profile_id ?? null, null);
});

test('business team member: claim refused, also when the Gift is already saved by the recipient', async () => {
  seedInstance({ status: 'delivered', recipient_profile_id: 'recipient-1', secure_token: 'link-member' });
  db.seed('profile_roles', [{ profile_id: 'staff-1', role: 'partner' }]);
  db.seed('partner_members', [{ id: 'm1', profile_id: 'staff-1', partner_id: 'p1', status: 'active' }]);
  const out = await claimGiftInstance('link-member', 'staff-1', 'staff@test.invalid');
  assert.equal(out.outcome, 'business_account');
});

test('a normal customer still saves the Gift; the recipient re-opening stays fine', async () => {
  const g = seedInstance({ status: 'delivered', recipient_profile_id: null, secure_token: 'link-customer' });
  assert.equal((await claimGiftInstance('link-customer', 'cust-1', 'c@test.invalid')).outcome, 'claimed');
  assert.equal(row(g.id).recipient_profile_id, 'cust-1');
  assert.equal((await claimGiftInstance('link-customer', 'cust-1', 'c@test.invalid')).outcome, 'already_claimed_by_you');
  assert.equal((await claimGiftInstance('link-customer', 'cust-2', 'd@test.invalid')).outcome, 'claimed_by_another_account');
});
