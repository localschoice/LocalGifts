/**
 * Voucher Strategy 1.0, spec sections 4, 5 and 7: expiry, issuance after verified payment, repeated webhooks, the terms snapshot.
 * Run: node --test --experimental-test-module-mocks __tests__/voucher.issuance.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { computeGiftExpiry, insertGiftInstance } = await import('../services/lg.webhook.service.js');
const { handleLgGiftWebhook, processPaidLgGiftPurchase } = await import('../controllers/lg.webhook.controller.js');
const { getGiftTemplateById, getGiftPaymentRow, getCheckoutIntent } = await import('../services/lg.checkout.service.js');
const { buildTermsSnapshot, getPurchasedTerms, getVoucherSource, buildVoucherPayload } = await import('../services/lg.voucher.service.js');
const { isRedemptionTokenShape, normalizeGiftCode } = await import('../constants/voucher.js');

const DAY = 24 * 60 * 60 * 1000;
const amsterdam = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam', dateStyle: 'short', timeStyle: 'medium' }).format(d);

test('expiry: no validity_days, no end_date is not null and at least 731 days', () => {
  const start = new Date('2026-11-06T10:30:00Z');
  const expiry = computeGiftExpiry({}, start);
  assert.ok(expiry instanceof Date);
  assert.ok(expiry - start >= 731 * DAY);
});

test('expiry: a shorter validity_days cannot shorten it', () => {
  const start = new Date('2026-11-06T10:30:00Z');
  assert.equal(computeGiftExpiry({ validity_days: 30 }, start).getTime(), computeGiftExpiry({}, start).getTime());
});

test('expiry: a longer validity_days is kept', () => {
  const start = new Date('2026-11-06T10:30:00Z');
  assert.ok(computeGiftExpiry({ validity_days: 1000 }, start) - start >= 1000 * DAY);
});

test('expiry: an end_date before the minimum does not shorten it', () => {
  const start = new Date('2026-11-06T10:30:00Z');
  assert.equal(computeGiftExpiry({ end_date: '2026-12-01T00:00:00Z' }, start).getTime(), computeGiftExpiry({}, start).getTime());
});

test('expiry: ends at 23:59:59.999 Amsterdam on the final day, winter time (UTC+1)', () => {
  const expiry = computeGiftExpiry({}, new Date('2026-11-06T10:30:00Z')); // +731 days = 2028-11-06
  assert.equal(expiry.toISOString(), '2028-11-06T22:59:59.999Z');
  assert.equal(amsterdam(expiry), '2028-11-06 23:59:59');
});

test('expiry: ends at 23:59:59.999 Amsterdam on the final day, summer time (UTC+2)', () => {
  const expiry = computeGiftExpiry({}, new Date('2026-06-15T10:30:00Z')); // +731 days = 2028-06-15
  assert.equal(expiry.toISOString(), '2028-06-15T21:59:59.999Z');
});

test('expiry: the final day is taken in Amsterdam, not UTC', () => {
  // 22:30Z on the 15th is already the 16th in Amsterdam (summer).
  const expiry = computeGiftExpiry({}, new Date('2026-06-15T22:30:00Z'));
  assert.equal(amsterdam(expiry), '2028-06-16 23:59:59');
});

test('expiry: on the DST change days it stays at least 731 x 24h and ends at local midnight', () => {
  for (const start of ['2026-03-29T00:30:00Z', '2026-03-29T01:30:00Z', '2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2028-03-26T00:30:00Z', '2028-10-29T00:30:00Z']) {
    const expiry = computeGiftExpiry({}, new Date(start));
    assert.ok(expiry - new Date(start) >= 731 * DAY, start);
    assert.match(amsterdam(expiry), / 23:59:59$/, start);
  }
});

test('expiry: over a leap year 731 days is never short of 24 calendar months', () => {
  const start = new Date('2027-03-01T12:00:00Z'); // 24 months later is 2029-03-01; 2028 has a leap day
  assert.ok(computeGiftExpiry({}, start) >= new Date('2029-03-01T12:00:00Z'));
});

function paymentFixture(giftId = IDS.gift, intentExtra = {}) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'buyer@stub.invalid', customer_name: 'Buyer', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_a', amount_cents: 5000, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: giftId, status: 'pending_payment', is_gift: false, ...intentExtra }]);
}

const deliver = (status = 'paid') => handleLgGiftWebhook({ paymentRowId: IDS.payment, status, metadata: {} });
const instances = () => db.rows('gift_instances').filter((i) => i.payment_id === IDS.payment);

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

test('issuance: new credentials, distinct from the public Gift-ID, and frozen voucher fields', async () => {
  paymentFixture();
  await deliver();
  const [g] = instances();
  assert.match(g.gift_id_public, /^LG-[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(normalizeGiftCode(g.gift_code), g.gift_code);
  assert.ok(isRedemptionTokenShape(g.redemption_token));
  assert.notEqual(g.gift_code, g.gift_id_public.slice(3));
  assert.equal(g.voucher_theme, 'yellow');
  assert.equal(g.terms_snapshot.version, 1);
  assert.equal(g.terms_snapshot_version, 1);
  assert.ok(g.expires_at);
  const payment = db.rows('payments').find((p) => p.id === IDS.payment);
  assert.equal(payment.status, 'paid');
  assert.equal(payment.gift_instance_id, g.id);
});

test('nothing is issued for a payment that is not paid', async () => {
  paymentFixture();
  for (const s of ['failed', 'canceled', 'expired']) await deliver(s);
  assert.equal(instances().length, 0);
});

test('webhook delivered repeatedly: one Gift, one set of emails, one quantity_sold', async () => {
  paymentFixture();
  for (let i = 0; i < 4; i += 1) await deliver();
  assert.equal(instances().length, 1);
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail').length, 1);
  assert.equal(db.rpcCalls.filter((c) => c.name === 'increment_gift_quantity_sold').length, 1);
});

test('webhook delivered concurrently: the unique index settles it, one Gift, no second email', async () => {
  paymentFixture();
  await Promise.all([deliver(), deliver(), deliver(), deliver(), deliver()]);
  assert.equal(instances().length, 1);
  assert.equal(emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail').length, 1);
  assert.equal(db.rpcCalls.filter((c) => c.name === 'increment_gift_quantity_sold').length, 1);
  assert.equal(db.rows('payments').find((p) => p.id === IDS.payment).gift_instance_id, instances()[0].id);
});

test('a crash after the insert: the retry finishes the bookkeeping without a new Gift or email', async () => {
  paymentFixture();
  db.failNext.payments = { update: { message: 'connection lost' } };
  const first = await processPaidLgGiftPurchase(await getGiftPaymentRow(IDS.payment), await getCheckoutIntent(IDS.intent), IDS.payment);
  assert.equal(first.ok, false);
  assert.equal(instances().length, 1);
  emails.length = 0;
  const retry = await processPaidLgGiftPurchase(await getGiftPaymentRow(IDS.payment), await getCheckoutIntent(IDS.intent), IDS.payment);
  assert.equal(retry.ok, true);
  assert.equal(instances().length, 1);
  assert.equal(emails.length, 0);
  assert.equal(db.rows('payments').find((p) => p.id === IDS.payment).status, 'paid');
  assert.equal(db.rows('lg_checkout_intents')[0].status, 'paid');
});

test('out of order: a late failed/canceled/expired does not undo a paid payment or reopen the intent', async () => {
  paymentFixture();
  await deliver();
  for (const s of ['failed', 'canceled', 'expired']) await deliver(s);
  assert.equal(db.rows('payments').find((p) => p.id === IDS.payment).status, 'paid');
  assert.equal(db.rows('lg_checkout_intents')[0].status, 'paid');
  assert.equal(instances().length, 1);
});

test('a real failure still reopens the intent', async () => {
  paymentFixture();
  await deliver('failed');
  assert.equal(db.rows('payments').find((p) => p.id === IDS.payment).status, 'failed');
  assert.equal(db.rows('lg_checkout_intents')[0].status, 'open');
});

test('a collision on a generated code is retried, not fatal', async () => {
  paymentFixture();
  db.failNext.gift_instances = { insert: { code: '23505', message: 'duplicate key value violates unique constraint "uq_gift_instances_gift_code"' } };
  await deliver();
  assert.equal(instances().length, 1);
});

test('Offer t.w.v. €79 sold for €59: theme burgundy, frozen with the purchase', async () => {
  paymentFixture(IDS.offer);
  await deliver();
  const [g] = instances();
  assert.equal(g.voucher_theme, 'burgundy');
  assert.equal(g.reference_value_cents, 7900);
  assert.equal(g.value_cents ?? null, null);
  assert.equal(g.balance_cents, null);
  assert.equal(g.price_paid_cents, 5900);
});

test('an unverified t.w.v. gets no colour and is not frozen', async () => {
  db.rows('gifts').find((g) => g.id === IDS.offer).reference_value_verified_at = null;
  paymentFixture(IDS.offer);
  await deliver();
  const [g] = instances();
  assert.equal(g.voucher_theme, null);
  assert.equal(g.reference_value_cents, null);
  const voucher = buildVoucherPayload(await getVoucherSource(g.id), { viewerIsHolder: true });
  assert.equal(voucher.theme, 'neutral');
  assert.equal(voucher.reference_value_cents, null);
});

test('the snapshot taken at Pay wins over a later edit of the Gift', async () => {
  const gift = await getGiftTemplateById(IDS.gift);
  const snapshot = buildTermsSnapshot(gift, gift.location, { valueCents: 5000, priceCents: 5000 });
  paymentFixture(IDS.gift, { terms_snapshot: snapshot });
  db.rows('gifts').find((g) => g.id === IDS.gift).offer_conditions_nl = 'Veel slechter';
  await deliver();
  assert.equal(instances()[0].terms_snapshot.gift.conditions_nl, 'Oud');
});

test('no snapshot at Pay: built at issuance', async () => {
  paymentFixture();
  await deliver();
  assert.equal(instances()[0].terms_snapshot.gift.conditions_nl, 'Oud');
  assert.equal(instances()[0].terms_snapshot.business.name, 'Bistro Noor');
  assert.equal(instances()[0].terms_snapshot.business.city, 'Zandvoort');
});

test('business edits public terms: the issued Gift keeps its original terms, on the card and the terms page', async () => {
  paymentFixture();
  await deliver();
  const [g] = instances();
  Object.assign(db.rows('gifts').find((x) => x.id === IDS.gift), { offer_conditions_nl: 'Nieuw', offer_conditions_en: 'New', title_nl: 'Anders', image_url: 'https://stub.invalid/new.jpg' });
  db.rows('locations').find((l) => l.id === IDS.location).name = 'Nieuwe Naam';
  const terms = await getPurchasedTerms(g.terms_token);
  assert.equal(terms.is_snapshot, true);
  assert.equal(terms.gift.conditions_nl, 'Oud');
  assert.equal(terms.gift.title_nl, 'Tegoed');
  assert.equal(terms.business.name, 'Bistro Noor');
  const voucher = buildVoucherPayload(await getVoucherSource(g.id), { viewerIsHolder: true });
  assert.equal(voucher.title_nl, 'Tegoed');
  assert.equal(voucher.business_name, 'Bistro Noor');
  assert.equal(voucher.image_url, 'https://stub.invalid/gift.jpg');
});

test('deleted or unlisted public Gift: purchased terms stay available', async () => {
  paymentFixture();
  await deliver();
  const [g] = instances();
  db.tables.gifts = db.rows('gifts').filter((x) => x.id !== IDS.gift);
  const terms = await getPurchasedTerms(g.terms_token);
  assert.equal(terms.gift.conditions_nl, 'Oud');
  assert.equal(terms.gift.title_nl, 'Tegoed');
});

test('the terms endpoint exposes no credential or personal data', async () => {
  paymentFixture(IDS.gift, { is_gift: true, delivery_mode: 'now', recipient_name: 'Anna', recipient_email: 'anna@stub.invalid' });
  await deliver();
  const [g] = instances();
  const body = JSON.stringify(await getPurchasedTerms(g.terms_token));
  for (const secret of [g.gift_code, g.redemption_token, g.secure_token, 'Anna', 'anna@stub.invalid', 'buyer@stub.invalid', 'Buyer']) assert.ok(!body.includes(secret), secret);
  assert.ok(!/price/.test(body));
});

test('terms: unknown or malformed token is null, without a query on bad input', async () => {
  assert.equal(await getPurchasedTerms('not-a-uuid'), null);
  assert.equal(await getPurchasedTerms('11111111-1111-4111-8111-111111111111'), null);
});

test('flexible Value: the theme follows the selected value, not the template', async () => {
  Object.assign(db.rows('gifts').find((g) => g.id === IDS.gift), { is_flexible_value: true, flexible_markup_cents: 0, value_cents: 1000, price_cents: 1000 });
  paymentFixture(IDS.gift, { selected_value_cents: 7500 });
  await deliver();
  const [g] = instances();
  assert.equal(g.voucher_theme, 'burgundy');
  assert.equal(g.balance_cents, 7500);
});

test('insertGiftInstance returns the existing Gift when the payment already has one', async () => {
  paymentFixture();
  await deliver();
  const gift = await getGiftTemplateById(IDS.gift);
  const again = await insertGiftInstance(gift, await getGiftPaymentRow(IDS.payment), await getCheckoutIntent(IDS.intent));
  assert.equal(again.alreadyIssued, true);
  assert.equal(again.id, instances()[0].id);
  assert.equal(instances().length, 1);
});
