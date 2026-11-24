/**
 * LocalGifts 1.0 section 8 - delivery statuses are derived from real fields (sent and opened are separate events). Run:
 * node --test __tests__/lg.deliveryStatus.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveDeliveryStatus, withDeliveryStatus, DELIVERY_STATUS as S } from '../services/lg.deliveryStatus.js';

const NOW = Date.parse('2026-10-22T12:00:00Z');
const ago = (min) => new Date(NOW - min * 60 * 1000).toISOString();
const d = (over) => deriveDeliveryStatus({ is_gift: true, status: 'delivered', delivery_mode: 'now', delivered_at: ago(60), ...over }, NOW);

test('Share it yourself: Ready to Share (no claim that anything was sent)', () => {
  assert.equal(d({ delivery_mode: 'share' }), S.READY_TO_SHARE);
});

test('Scheduled: Scheduled; cancelled by the buyer: Cancelled (the status itself stays scheduled)', () => {
  assert.equal(d({ status: 'scheduled', delivery_mode: 'scheduled', delivered_at: null }), S.SCHEDULED);
  assert.equal(d({ status: 'scheduled', delivery_mode: 'scheduled', delivered_at: null, schedule_cancelled_at: ago(5) }), S.CANCELLED);
});

test('Send now: Sending until the provider confirms, then Accepted by Email Provider', () => {
  assert.equal(d({ delivered_at: ago(1) }), S.SENDING);
  assert.equal(d({ delivered_at: ago(1), recipient_email_message_id: 'msg_1' }), S.ACCEPTED);
});

test('an older delivered gift with no provider confirmation is plainly "sent", never stuck on Sending', () => {
  assert.equal(d({ delivered_at: ago(60 * 24 * 30) }), S.SENT);
});

test('failure is its own status and recoverable', () => {
  assert.equal(d({ status: 'delivery_failed' }), S.FAILED);
});

test('sent and opened are separate events: opened only once the recipient actually opened it', () => {
  assert.equal(d({ recipient_email_message_id: 'msg_1', revealed_at: null }), S.ACCEPTED);
  assert.equal(d({ recipient_email_message_id: 'msg_1', revealed_at: ago(3) }), S.OPENED);
  assert.equal(d({ delivery_mode: 'share', revealed_at: ago(3) }), S.OPENED);
});

test('a used gift was opened; a purchase for yourself has no delivery status; refunds are not a delivery status', () => {
  assert.equal(d({ status: 'redeemed', revealed_at: ago(3) }), S.OPENED);
  assert.equal(deriveDeliveryStatus({ is_gift: false, status: 'delivered' }, NOW), null);
  assert.equal(d({ status: 'refunded' }), null);
});

test('withDeliveryStatus adds the status and strips the internal provider message id', () => {
  const out = withDeliveryStatus({ is_gift: true, status: 'delivered', delivery_mode: 'now', delivered_at: ago(60), recipient_email_message_id: 'secret-msg-id', id: 'x' }, NOW);
  assert.equal(out.delivery_status, S.ACCEPTED);
  assert.equal('recipient_email_message_id' in out, false);
  assert.equal(out.id, 'x');
});
