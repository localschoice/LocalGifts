/**
 * Universal Purchase Flow (23 Nov 2026), AFTER payment: the real Mollie webhook handler issues the Gift from the order, the receipt email
 * carries the right fees and (Self Receive + Gift Reveal only) the Reveal-only link, the share page shows the Reveal without any Gift
 * credential, and the owner's own Gift link hands them the share link. Mollie and email are stubbed; everything else is the real code.
 * Run: node --test --experimental-test-module-mocks __tests__/purchaseFlow.e2e.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { getRevealShare, getRevealTeaser } = await import('../controllers/lg.public.controller.js');
const { SHARE_TOKEN_RE } = await import('../services/lg.purchaseFlow.service.js');
const { verifyReceiptCode } = await import('../services/lg.giftReceiptCode.service.js');

const call = async (handler, params, headers = {}) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } };
  await handler({ params, query: {}, body: {}, headers }, res);
  return res;
};
const CARD = { set_id: null, locale: 'nl', front: { kicker: 'EEN ECHT BEDANKJE', headline: ['Alleen dankjewel', 'voelde te weinig'], accent: '', closing: 'Een bericht.' }, back_suggestion: null, back_variant: null, card_label: null, front_edited: true, giver_joins: false };

function seedOrder(intent, amount) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'buyer@stub.invalid', customer_name: 'Clement', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_live', amount_cents: amount, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', locale: 'nl', card_style: 'classic', ...intent }]);
}
const issued = () => db.rows('gift_instances').filter((i) => i.payment_id === IDS.payment);
const receipt = () => emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail');

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

test('Zelf ontvangen + stap voor stap + video: one Gift, choice frozen, Reveal-only link, receipt with €1.99 + €0.99 and the link', async () => {
  seedOrder({
    is_gift: false, personalisation_mode: 'guided', personal_message: 'Zondag ontbijten we samen!', video_message_url: 'lg-videos/int/v.mp4',
    occasion: 'Thank you', sender_name: 'Clement', card_enabled: true, card_copy: CARD, card_display_name: 'Mam en pap',
    service_fee_cents: 199, video_fee_cents: 99, amount_cents: 2500 + 298,
  }, 2798);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} }); // repeated notification
  const list = issued();
  assert.equal(list.length, 1, 'a repeated payment notification never issues a second Gift');
  const g = list[0];
  assert.equal(g.is_gift, false);
  assert.equal(g.personalisation_mode, 'guided');
  assert.match(g.reveal_share_token, SHARE_TOKEN_RE);
  assert.notEqual(g.reveal_share_token, g.secure_token);
  assert.equal(g.video_message_url, 'lg-videos/int/v.mp4', 'the Self Receive video is kept');
  assert.equal(g.personal_message, 'Zondag ontbijten we samen!');
  assert.equal(g.card_enabled, true);

  const mails = receipt();
  assert.equal(mails.length, 1, 'one buyer receipt');
  assert.equal(mails[0].args.cardFeeCents, 199);
  assert.equal(mails[0].args.videoFeeCents, 99);
  assert.equal(mails[0].args.revealShareToken, g.reveal_share_token);
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftReceivedEmail').length, 0, 'no recipient email for a Gift you keep yourself');

  // the shared link: the Reveal only
  const share = await call(getRevealShare, { share_token: g.reveal_share_token });
  assert.equal(share.code, 200);
  assert.equal(share.body.personal_message, 'Zondag ontbijten we samen!');
  assert.equal(share.body.card_display_name, 'Mam en pap');
  const json = JSON.stringify(share.body);
  for (const secret of [g.secure_token, g.gift_code, g.gift_id_public, g.redemption_token, 'buyer@stub.invalid']) {
    if (secret) assert.ok(!json.includes(secret), `share response must not contain ${secret}`);
  }
  assert.equal(db.rows('gift_instances')[0].revealed_at ?? null, null, 'opening the share link does not mark the Gift as opened');

  // the owner's own Gift link: their share link, and the Reveal reads as a personal one
  const teaser = await call(getRevealTeaser, { secure_token: g.secure_token });
  assert.equal(teaser.code, 200);
  assert.equal(teaser.body.reveal_share_token, g.reveal_share_token);
  assert.equal(teaser.body.personalised, true);
});

test('Cadeau versturen + verder zonder Gift Reveal: recipient owns it, no card, no share link, receipt with €1.99 only', async () => {
  seedOrder({
    is_gift: true, personalisation_mode: 'none', recipient_name: 'Sanne', delivery_mode: 'share', personal_message: null, video_message_url: null,
    card_enabled: false, service_fee_cents: 199, video_fee_cents: 0, amount_cents: 2500 + 199,
  }, 2699);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const [g] = issued();
  assert.ok(g, 'Gift issued');
  assert.equal(g.is_gift, true);
  assert.equal(g.personalisation_mode, 'none');
  assert.equal(g.reveal_share_token ?? null, null);
  assert.equal(g.card_enabled, false);
  const [mail] = receipt();
  assert.equal(mail.args.cardFeeCents, 199);
  assert.equal(mail.args.videoFeeCents, 0);
  assert.equal(mail.args.revealShareToken ?? null, null);
  // Gift security (7 Dec 2026): a shared Gift opens after its Receipt code (the guest buyer gets it in the receipt)
  assert.match(mail.args.receiptCode, /^\d{6}$/);
  assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token })).body.access, 'receipt_code');
  const { access_token: accessToken } = await verifyReceiptCode({ secureToken: g.secure_token, code: mail.args.receiptCode, ip: '10.0.0.1' });
  const teaser = await call(getRevealTeaser, { secure_token: g.secure_token }, { 'x-gift-access': accessToken });
  assert.equal(teaser.body.card_enabled, false, 'the recipient gets the Gift without a card');
  assert.equal(teaser.body.reveal_share_token, null);
});

test('a failed payment issues nothing and sends no receipt', async () => {
  seedOrder({ is_gift: false, personalisation_mode: 'guided', card_enabled: true, service_fee_cents: 199, video_fee_cents: 0, amount_cents: 2699 }, 2699);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'failed', metadata: {} });
  assert.equal(issued().length, 0);
  assert.equal(receipt().length, 0);
});
