/**
 * Universal Purchase Flow (client brief 23 Nov 2026, migration 236): the popup choice is enforced server-side ("without Gift Reveal" can
 * never carry a card, message or video, nor a video fee), and Self Receive + Gift Reveal gets a Reveal-only link that can never expose the
 * secure Gift link, QR code, Gift code or ownership.
 * Run: node --test --experimental-test-module-mocks __tests__/purchaseFlow.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const flow = await import('../services/lg.purchaseFlow.service.js');
const { getRevealShare } = await import('../controllers/lg.public.controller.js');

const call = async (handler, params) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ params, query: {}, body: {}, headers: {} }, res);
  return res;
};

beforeEach(() => { db.reset(); seedBusiness(); });

test('personalisation_mode: only guided | editor | none; "none" clears card, message and video in the body', () => {
  assert.match(flow.normalizePersonalisationBody({ personalisation_mode: 'fancy' }), /personalisation_mode must be one of/);
  for (const mode of ['guided', 'editor']) {
    const body = { personalisation_mode: mode, card_enabled: true, personal_message: 'Hoi', video_message_url: 'https://x/v.mp4' };
    assert.equal(flow.normalizePersonalisationBody(body), null);
    assert.equal(body.personal_message, 'Hoi');
    assert.equal(body.video_message_url, 'https://x/v.mp4');
  }
  const none = { personalisation_mode: 'none', card_enabled: true, personal_message: 'Hoi', video_message_url: 'https://x/v.mp4' };
  assert.equal(flow.normalizePersonalisationBody(none), null);
  assert.deepEqual([none.card_enabled, none.personal_message, none.video_message_url], [false, null, null]);
  assert.equal(flow.normalizePersonalisationBody({}), null); // an older client that sends no mode keeps working
});

test('pay-time route check: "none" with a card, message, video or video fee is refused; a clean "none" and every other mode pass', () => {
  const clean = { video_message_url: null, video_fee_cents: 0, personal_message: null };
  assert.equal(flow.routeMismatch('none', clean, { card_enabled: false }), null);
  assert.equal(flow.routeMismatch('none', { ...clean, video_message_url: 'v' }, { card_enabled: false }).code, 'route_mismatch');
  assert.equal(flow.routeMismatch('none', { ...clean, video_fee_cents: 99 }, { card_enabled: false }).code, 'route_mismatch');
  assert.equal(flow.routeMismatch('none', { ...clean, personal_message: 'x' }, { card_enabled: false }).code, 'route_mismatch');
  assert.equal(flow.routeMismatch('none', clean, { card_enabled: true }).code, 'route_mismatch');
  assert.equal(flow.routeMismatch('guided', { ...clean, video_message_url: 'v' }, { card_enabled: true }), null);
  assert.equal(flow.routeMismatch(null, { ...clean, video_message_url: 'v' }, { card_enabled: true }), null);
});

test('who gets a Reveal-only link: Self Receive with a Gift Reveal only', () => {
  assert.equal(flow.wantsShareLink({ isGift: false, mode: 'guided', cardEnabled: true }), true);
  assert.equal(flow.wantsShareLink({ isGift: false, mode: 'editor', cardEnabled: true }), true);
  assert.equal(flow.wantsShareLink({ isGift: false, mode: 'none', cardEnabled: false }), false);
  assert.equal(flow.wantsShareLink({ isGift: false, mode: 'guided', cardEnabled: false }), false);
  assert.equal(flow.wantsShareLink({ isGift: true, mode: 'guided', cardEnabled: true }), false); // the recipient owns that Gift
});

test('issue: the share token is created once (a repeated payment notification never makes a second link) and the mode is frozen', async () => {
  const g = seedInstance({ status: 'delivered', is_gift: false, secure_token: 'a'.repeat(64) });
  db.seed('lg_checkout_intents', [{ id: 'int-s', status: 'paid', is_gift: false, personalisation_mode: 'guided' }]);
  const first = await flow.attachPurchaseFlowToInstance(g.id, { id: 'int-s', is_gift: false }, true);
  assert.match(first, flow.SHARE_TOKEN_RE);
  assert.notEqual(first, g.secure_token);
  const again = await flow.attachPurchaseFlowToInstance(g.id, { id: 'int-s', is_gift: false }, true);
  assert.equal(again, first);
  const row = db.rows('gift_instances').find((r) => r.id === g.id);
  assert.equal(row.personalisation_mode, 'guided');
  assert.equal(row.reveal_share_token, first);
});

test('issue: a gift to someone else and a purchase without Gift Reveal get no share link', async () => {
  const sent = seedInstance({ status: 'delivered', is_gift: true });
  db.seed('lg_checkout_intents', [{ id: 'int-g', status: 'paid', is_gift: true, personalisation_mode: 'guided' }, { id: 'int-n', status: 'paid', is_gift: false, personalisation_mode: 'none' }]);
  assert.equal(await flow.attachPurchaseFlowToInstance(sent.id, { id: 'int-g', is_gift: true }, true), null);
  const self = seedInstance({ status: 'delivered', is_gift: false });
  assert.equal(await flow.attachPurchaseFlowToInstance(self.id, { id: 'int-n', is_gift: false }, false), null);
});

test('GET /reveal-share/:token: the Reveal only - never the secure link, Gift code, public id, balance, expiry, owner or emails', async () => {
  const token = 'Abcdefghijklmnopqrstuvwxyz012345';
  const g = seedInstance({
    status: 'delivered', is_gift: false, reveal_share_token: token, secure_token: 'f'.repeat(64), gift_code: 'SECRET-CODE-1', gift_id_public: 'LG-PUBLIC-9',
    redemption_token: 'red-tok-7', buyer_email: 'owner@test.invalid', buyer_profile_id: 'owner-9', balance_cents: 4321, expires_at: '2028-01-01T00:00:00Z',
    sender_name: 'Clement', personal_message: 'Zondag ontbijten we samen!', occasion: 'Thank you', value_cents: 5000,
  });
  const res = await call(getRevealShare, { share_token: token });
  assert.equal(res.code, 200);
  assert.equal(res.body.shared, true);
  assert.equal(res.body.personal_message, 'Zondag ontbijten we samen!');
  assert.equal(res.body.sender_name, 'Clement');
  const json = JSON.stringify(res.body);
  for (const secret of [g.secure_token, 'SECRET-CODE-1', 'LG-PUBLIC-9', 'red-tok-7', 'owner@test.invalid', 'owner-9', '4321', '2028-01-01', token]) {
    assert.ok(!json.includes(secret), `the share response must not contain ${secret}`);
  }
  for (const key of ['secure_token', 'gift_code', 'gift_id_public', 'qr', 'qr_code', 'balance_cents', 'expires_at', 'redemption_token', 'buyer_email', 'recipient_email']) {
    assert.ok(!(key in res.body) && !(key in (res.body.gift ?? {})), `no ${key}`);
  }
});

test('GET /reveal-share/:token: unknown / malformed / a secure Gift token / a gift-to-someone-else = 404; refunded = 410', async () => {
  assert.equal((await call(getRevealShare, { share_token: 'nope' })).code, 404);
  const g = seedInstance({ status: 'delivered', is_gift: false, secure_token: 'e'.repeat(64) });
  assert.equal((await call(getRevealShare, { share_token: g.secure_token })).code, 404); // the Gift's own link is never a share link
  seedInstance({ status: 'delivered', is_gift: true, reveal_share_token: 'B'.repeat(32) });
  assert.equal((await call(getRevealShare, { share_token: 'B'.repeat(32) })).code, 404);
  seedInstance({ status: 'refunded', is_gift: false, reveal_share_token: 'C'.repeat(32) });
  assert.equal((await call(getRevealShare, { share_token: 'C'.repeat(32) })).code, 410);
});

test('#24: the signature typed on the card is saved for a Self Receive Gift Reveal, kept when a later save omits it, dropped without Reveal', async () => {
  const { updateCheckoutIntent } = await import('../controllers/lg.checkout.controller.js');
  db.seed('lg_checkout_intents', [{ id: 'int-sig', gift_template_id: IDS.gift, status: 'open', locale: 'nl', is_gift: false }]);
  const patch = async (body) => {
    const r = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await updateCheckoutIntent({ params: { intent_id: 'int-sig' }, body: { gift_id: IDS.gift, is_gift: false, locale: 'nl', delivery_mode: 'now', ...body } }, r);
    return r;
  };
  const row = () => db.rows('lg_checkout_intents').find((i) => i.id === 'int-sig');
  assert.equal((await patch({ personalisation_mode: 'guided', sender_name: '  Clement  ' })).statusCode, 200);
  assert.equal(row().sender_name, 'Clement');
  await patch({ buyer_email: 'b@stub.invalid' }); // the payment page's own save: no sender in the body
  assert.equal(row().sender_name, 'Clement');
  await patch({ personalisation_mode: 'none', sender_name: 'Clement' });
  assert.equal(row().sender_name, null);
});
