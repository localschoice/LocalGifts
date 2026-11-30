/**
 * Checkout brief 02 (30 Nov 2026, migration 254): Receive Yourself + an optional Gift Reveal sent to another person.
 *  - Step 3 collects the Reveal recipient's name + email; they are kept apart from recipient_email (the owner) and cleared for a gift to
 *    someone else or a purchase without Gift Reveal.
 *  - Paying a Self Receive Gift Reveal without them is refused.
 *  - After payment the buyer keeps the Gift (no ownership transfer); the Reveal recipient gets ONE email with the Reveal-only link, also on
 *    repeated payment notifications; a failed send is retried by a later run, never doubled.
 *  - The shared payload carries no Gift credential; opening it from the email marks only the Reveal as opened.
 * Run: node --test --experimental-test-module-mocks __tests__/selfReveal.30nov.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const flow = await import('../services/lg.purchaseFlow.service.js');
const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { getRevealShare, getRevealTeaser, markRevealShareOpenedHandler } = await import('../controllers/lg.public.controller.js');
const { updateCheckoutIntent, getCheckoutIntent } = await import('../controllers/lg.checkout.controller.js');

const call = async (handler, params, body = {}) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ params, query: {}, body, headers: {} }, res);
  return res;
};
const CARD = { set_id: null, locale: 'nl', front: { kicker: 'SAMEN', headline: ['Zondag', 'ontbijten we samen'], accent: '', closing: '' }, back_suggestion: null, back_variant: null, card_label: null, front_edited: true, giver_joins: true };
const issued = () => db.rows('gift_instances').filter((i) => i.payment_id === IDS.payment);
const revealMails = () => emails.filter((e) => e.name === 'sendLgRevealShareEmail');

function seedOrder(intent) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'buyer@stub.invalid', customer_name: 'Clement', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_self', amount_cents: 5199, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', locale: 'nl', card_style: 'classic', service_fee_cents: 199, video_fee_cents: 0, amount_cents: 5199, ...intent }]);
}
const SELF_REVEAL = {
  is_gift: false, personalisation_mode: 'editor', personal_message: 'Zondag ontbijten we samen!', occasion: 'Thank you', sender_name: 'Clement',
  card_enabled: true, card_copy: CARD, reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid',
};

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

test('body: the Reveal recipient email must be valid, the name at most 80 characters; both are normalised', () => {
  assert.match(flow.normalizeRevealRecipientBody({ reveal_recipient_email: 'not-an-email' }), /valid email/);
  assert.match(flow.normalizeRevealRecipientBody({ reveal_recipient_name: 'x'.repeat(81) }), /at most 80/);
  const body = { reveal_recipient_email: '  Mam@Stub.Invalid ', reveal_recipient_name: '  Mam \n en pap ' };
  assert.equal(flow.normalizeRevealRecipientBody(body), null);
  assert.deepEqual([body.reveal_recipient_email, body.reveal_recipient_name], ['mam@stub.invalid', 'Mam en pap']);
  const cleared = { reveal_recipient_email: '', reveal_recipient_name: '' };
  assert.equal(flow.normalizeRevealRecipientBody(cleared), null);
  assert.deepEqual([cleared.reveal_recipient_email, cleared.reveal_recipient_name], [null, null]);
  assert.equal(flow.normalizeRevealRecipientBody({}), null); // older clients send nothing
});

test('pay check: Self Receive + Gift Reveal needs name + email; without Gift Reveal, a gift to someone else or before migration 254 it does not', () => {
  const ok = { available: true, name: 'Mam', email: 'mam@stub.invalid' };
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'editor', cardEnabled: true, recipient: ok }), null);
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'guided', cardEnabled: true, recipient: { ...ok, email: null } }).code, 'reveal_recipient_required');
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'editor', cardEnabled: true, recipient: { ...ok, name: null } }).code, 'reveal_recipient_required');
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'none', cardEnabled: false, recipient: { available: true } }), null);
  assert.equal(flow.revealRecipientMissing({ isGift: true, mode: 'editor', cardEnabled: true, recipient: { available: true } }), null);
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: null, cardEnabled: true, recipient: { available: true } }), null); // a checkout from before 23 Nov
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'editor', cardEnabled: true, recipient: { available: false } }), null);
});

test('PATCH: the Reveal recipient is saved for Self Receive + Gift Reveal, kept by a save without it, cleared without Gift Reveal or for a gift', async () => {
  db.seed('lg_checkout_intents', [{ id: 'int-sr', gift_template_id: IDS.gift, status: 'open', locale: 'nl', is_gift: false }]);
  const patch = (body) => call(updateCheckoutIntent, { intent_id: 'int-sr' }, { gift_id: IDS.gift, is_gift: false, locale: 'nl', delivery_mode: 'now', ...body });
  const row = () => db.rows('lg_checkout_intents').find((i) => i.id === 'int-sr');
  const r1 = await patch({ personalisation_mode: 'editor', reveal_recipient_name: 'Mam', reveal_recipient_email: 'Mam@Stub.Invalid' });
  assert.equal(r1.code, 200);
  assert.equal(r1.body.reveal_recipient_email, 'mam@stub.invalid');
  assert.equal(row().recipient_email ?? null, null, 'never stored as the owner email');
  await patch({ buyer_email: 'buyer@stub.invalid' }); // the payment page's own save: no Reveal fields in the body
  assert.deepEqual([row().reveal_recipient_name, row().reveal_recipient_email], ['Mam', 'mam@stub.invalid']);
  const resume = await call(getCheckoutIntent, { intent_id: 'int-sr' });
  assert.equal(resume.body.reveal_recipient_name, 'Mam', 'the resumed intent brings the fields back to Step 3');
  assert.equal((await patch({ reveal_recipient_email: 'nope' })).code, 400);
  await patch({ personalisation_mode: 'none' }); // "Remove" on Step 3
  assert.deepEqual([row().reveal_recipient_name, row().reveal_recipient_email], [null, null]);
  await patch({ personalisation_mode: 'editor', reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' });
  await patch({ is_gift: true, delivery_mode: 'share', recipient_name: 'Sanne', reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' });
  assert.deepEqual([row().reveal_recipient_name, row().reveal_recipient_email], [null, null], 'a gift to someone else has no separate Reveal recipient');
});

test('after payment: the buyer keeps the Gift, the Reveal recipient gets ONE email with the Reveal-only link, also on repeated notifications', async () => {
  seedOrder(SELF_REVEAL);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const list = issued();
  assert.equal(list.length, 1);
  const g = list[0];
  // no ownership transfer
  assert.equal(g.is_gift, false);
  assert.equal(g.buyer_email, 'buyer@stub.invalid');
  assert.equal(g.recipient_email ?? null, null, 'the Reveal recipient never becomes the owner / claim email');
  assert.equal(g.reveal_recipient_email, 'mam@stub.invalid');
  assert.equal(g.reveal_recipient_name, 'Mam');
  assert.match(g.reveal_share_token, flow.SHARE_TOKEN_RE);
  assert.ok(g.reveal_share_sent_at, 'send moment stored');
  // exactly one Reveal email, to the Reveal recipient, carrying the share token only
  const mails = revealMails();
  assert.equal(mails.length, 1, 'sent once, however often Mollie notifies');
  assert.equal(mails[0].args.to, 'mam@stub.invalid');
  assert.equal(mails[0].args.shareToken, g.reveal_share_token);
  assert.equal(mails[0].args.recipientName, 'Mam');
  assert.equal(mails[0].args.senderName, 'Clement');
  const mailJson = JSON.stringify(mails[0].args);
  for (const secret of [g.secure_token, g.gift_code, g.gift_id_public, g.redemption_token]) assert.ok(!mailJson.includes(secret), `the Reveal email never carries ${secret}`);
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftReceivedEmail').length, 0, 'no Gift (ownership) email to anyone');
  const receipts = emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail');
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].args.to, 'buyer@stub.invalid', 'the receipt (and the Gift) stays with the buyer');
});

test('the shared payload has no code / QR / owner data; opening from the email marks the Reveal only, never the Gift', async () => {
  seedOrder(SELF_REVEAL);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const [g] = issued();
  const share = await call(getRevealShare, { share_token: g.reveal_share_token });
  assert.equal(share.code, 200);
  assert.equal(share.body.recipient_name, 'Mam', 'the Reveal greets the person it was sent to');
  const json = JSON.stringify(share.body);
  for (const secret of [g.secure_token, g.gift_code, g.gift_id_public, g.redemption_token, 'buyer@stub.invalid', 'mam@stub.invalid']) {
    assert.ok(!json.includes(secret), `share response must not contain ${secret}`);
  }
  for (const key of ['secure_token', 'gift_code', 'gift_id_public', 'qr', 'qr_code', 'redemption_token', 'balance_cents', 'expires_at', 'recipient_email', 'reveal_recipient_email']) {
    assert.ok(!(key in share.body) && !(key in (share.body.gift ?? {})), `no ${key}`);
  }
  const row = () => db.rows('gift_instances').find((r) => r.id === g.id);
  assert.equal(row().reveal_share_opened_at ?? null, null, 'reading the share payload marks nothing');
  const statusBefore = row().status;
  assert.equal((await call(markRevealShareOpenedHandler, { share_token: g.reveal_share_token })).code, 204);
  assert.ok(row().reveal_share_opened_at, 'the Reveal is marked opened');
  assert.equal(row().revealed_at ?? null, null, 'the Gift itself is not marked as revealed');
  assert.equal(row().status, statusBefore, 'the Gift status is unchanged');
  const firstOpen = row().reveal_share_opened_at;
  await call(markRevealShareOpenedHandler, { share_token: g.reveal_share_token });
  assert.equal(row().reveal_share_opened_at, firstOpen, 'first opening only');
  assert.equal((await call(markRevealShareOpenedHandler, { share_token: g.secure_token })).code, 204); // a Gift token marks nothing
  // the owner sees to whom it went (name only) and that it was opened
  const teaser = await call(getRevealTeaser, { secure_token: g.secure_token });
  assert.equal(teaser.body.reveal_share_delivery.recipient_name, 'Mam');
  assert.ok(teaser.body.reveal_share_delivery.sent_at && teaser.body.reveal_share_delivery.opened_at);
  assert.ok(!JSON.stringify(teaser.body).includes('mam@stub.invalid'), 'the Reveal recipient email is not echoed');
});

test('a failed Reveal email is retried by a later notification and still sent only once', async () => {
  seedOrder(SELF_REVEAL);
  emails.failNext = 'sendLgRevealShareEmail';
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const [g] = issued();
  assert.equal(revealMails().length, 0);
  assert.equal(db.rows('gift_instances').find((r) => r.id === g.id).reveal_share_sent_at ?? null, null, 'a failed send releases the claim');
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(revealMails().length, 1);
});

test('no Reveal email without Gift Reveal, without a Reveal recipient, or for a gift to someone else', async () => {
  seedOrder({ ...SELF_REVEAL, personalisation_mode: 'none', card_enabled: false, personal_message: null });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(revealMails().length, 0);
  assert.equal(issued()[0].reveal_recipient_email ?? null, null);

  db.reset(); emails.length = 0; seedBusiness();
  seedOrder({ ...SELF_REVEAL, reveal_recipient_name: null, reveal_recipient_email: null }); // e.g. a checkout paid before migration 254
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(revealMails().length, 0);
  assert.ok(issued()[0].reveal_share_token, 'the buyer still gets the share link to pass on themselves');

  db.reset(); emails.length = 0; seedBusiness();
  seedOrder({ ...SELF_REVEAL, is_gift: true, recipient_name: 'Sanne', recipient_email: 'sanne@stub.invalid', delivery_mode: 'now' });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(revealMails().length, 0);
  assert.equal(issued()[0].reveal_recipient_email ?? null, null);
});

test('the Reveal email: NL/EN copy, sender named, links to the Reveal-only page, says the sender keeps the Gift, never an email as name', async () => {
  const { buildRevealShareEmail } = await import('../lib/email.revealShare.js');
  const url = 'https://app.stub.invalid/reveal-share/Abcdefghijklmnopqrstuvwxyz012345?via=email';
  const nl = buildRevealShareEmail({ locale: 'nl', senderName: 'Clement', recipientName: 'Mam', shareUrl: url, helpUrl: 'https://app.stub.invalid/support' });
  assert.equal(nl.subject, 'Clement heeft een Gift Reveal voor je klaargezet.');
  assert.ok(nl.html.includes(url) && nl.text.includes(url));
  assert.ok(nl.text.includes('Hoi Mam,') && nl.text.includes('Clement beheert de Gift zelf'));
  assert.ok(!/gifts\/reveal\/|\bQR\b|\bcode\b/i.test(nl.text), 'no Gift link, QR or code');
  const en = buildRevealShareEmail({ locale: 'en', senderName: 'buyer@stub.invalid', recipientName: '', shareUrl: url, helpUrl: 'x' });
  assert.equal(en.subject, 'Someone has a Gift Reveal for you.');
  assert.ok(!en.html.includes('buyer@stub.invalid'));
});

test('pay step: a Self Receive Gift Reveal without the Reveal recipient is refused before Mollie; with one it passes that check', async () => {
  const { payCheckoutIntent } = await import('../controllers/lg.checkout.controller.js');
  db.seed('lg_checkout_intents', [{
    id: 'int-pay', gift_template_id: IDS.gift, status: 'open', locale: 'nl', is_gift: false, personalisation_mode: 'editor', card_enabled: true,
    buyer_email: 'buyer@stub.invalid', occasion: 'Thank you', delivery_mode: 'now', amount_cents: 5199, service_fee_cents: 199, video_fee_cents: 0,
  }]);
  const refused = await call(payCheckoutIntent, { intent_id: 'int-pay' }, { method: 'ideal' });
  assert.equal(refused.code, 400);
  assert.equal(refused.body.error, 'reveal_recipient_required');
  Object.assign(db.rows('lg_checkout_intents').find((i) => i.id === 'int-pay'), { reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' });
  const next = await call(payCheckoutIntent, { intent_id: 'int-pay' }, { method: 'ideal' });
  assert.notEqual(next.body?.error, 'reveal_recipient_required');
  // the harness Mollie stub has no payments.create, so reaching it ends in 'Payment initiation failed': the request got past every check
  assert.equal(next.body?.error, 'Payment initiation failed', `got past the Reveal check to Mollie (${next.code} ${JSON.stringify(next.body)})`);
});
