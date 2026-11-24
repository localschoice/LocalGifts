/**
 * Client answer 14 (19 Nov 2026): the recipient cancels a delivery request before the restaurant accepts it; after acceptance they
 * are told to contact the restaurant; the Gift always stays valid. Notification copy per actor.
 * Run: node --test --experimental-test-module-mocks __tests__/delivery.recipientCancel.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const d = await import('../services/lg.homeDelivery.service.js');
const { COPY } = await import('../services/lg.deliveryNotify.service.js');
const transitions = [];
d.setTransitionListener((evt) => transitions.push(evt));

const future = () => new Date(Date.now() + 10 * 60000).toISOString();
const past = () => new Date(Date.now() - 60000).toISOString();
function setup(status, expiresAt = future()) {
  const inst = seedInstance({ type: 'offer', secure_token: 'tok-cancel', status: 'delivered' });
  db.rows('locations').find((l) => l.id === IDS.location).contact = { phone: '0201234567' };
  db.seed('lg_delivery_entitlements', [{ gift_instance_id: inst.id, recipient_pc4: '1017', snapshot: {} }]);
  db.seed('lg_delivery_requests', [{ id: 'req-1', gift_instance_id: inst.id, location_id: IDS.location, status, expires_at: expiresAt, created_at: new Date().toISOString(), reference: 'LG-12345' }]);
  return inst;
}
const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };
const req = () => db.rows('lg_delivery_requests').find((r) => r.id === 'req-1');

beforeEach(() => { db.reset(); seedBusiness(); transitions.length = 0; });

test('waiting request: the recipient cancels it, the Gift stays valid, the restaurant is told', async () => {
  const inst = setup('requested');
  const out = await d.cancelRequestForToken('tok-cancel', { request_id: 'req-1' });
  assert.equal(out.status, 'cancelled');
  assert.equal(req().status, 'cancelled');
  assert.equal(db.rows('gift_instances').find((i) => i.id === inst.id).status, 'delivered');
  const ev = db.rows('lg_delivery_request_events').filter((e) => e.request_id === 'req-1');
  assert.deepEqual(ev.map((e) => [e.previous_status, e.new_status, e.actor_type]), [['requested', 'cancelled', 'recipient']]);
  assert.equal(transitions.at(-1).actor, 'recipient');
  assert.ok(COPY.nl.business.cancelled_by_recipient && COPY.en.business.cancelled_by_recipient, 'restaurant copy NL/EN');
  assert.ok(COPY.nl.recipient.cancelled_by_recipient.includes('blijft geldig') && COPY.en.recipient.cancelled.includes('stays valid'), 'recipient copy says the Gift stays valid');
  // a second tap does not cancel twice
  assert.equal(await code(() => d.cancelRequestForToken('tok-cancel')), 'action_not_available');
  assert.equal(db.rows('lg_delivery_request_events').length, 1);
});

test('accepted / preparing / on the way: contact the restaurant, nothing changes', async () => {
  for (const status of ['confirmed', 'preparing', 'on_the_way']) {
    db.reset(); seedBusiness();
    setup(status);
    let caught;
    try { await d.cancelRequestForToken('tok-cancel'); } catch (e) { caught = e; }
    assert.equal(caught?.code, 'contact_business', status);
    assert.equal(caught?.phone, '0201234567');
    assert.equal(req().status, status);
  }
});

test('an expired request cannot be cancelled and is recorded as expired; a new request stays possible', async () => {
  setup('requested', past());
  assert.equal(await code(() => d.cancelRequestForToken('tok-cancel')), 'action_not_available');
  assert.equal(req().status, 'expired');
  assert.ok(!d.ACTIVE.includes('cancelled') && !d.ACTIVE.includes('expired') && !d.ACTIVE.includes('declined'), 'finished attempts never block a new request');
});

test('stale screen: a different request id is refused', async () => {
  setup('requested');
  assert.equal(await code(() => d.cancelRequestForToken('tok-cancel', { request_id: 'old-req' })), 'stale_status');
  assert.equal(req().status, 'requested');
});
