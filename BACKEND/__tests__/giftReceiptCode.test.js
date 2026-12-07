/**
 * Gift security (proposal 4 Dec 2026, client approval 7 Dec 2026): the Receipt code of a Gift the buyer shares themselves.
 *  - issued once after payment (hashed + encrypted, never stored plain), guest buyers get it in the receipt email, a repeat is harmless
 *  - without a code session the link gives nothing (teaser, reveal, voucher download, delivery, claim); a correct code opens it on that
 *    device for 30 days (capped at the Gift's validity), another device needs the code again
 *  - five wrong tries -> 15 minutes; RECEIPT_CODE_MAX_FAILED wrong tries -> locked until the sender makes a New code
 *  - New code: old code and every device session stop working; refused once saved
 *  - claim needs a code session and ends the sessions; once saved only the owner sees the Gift through the link
 *  - guest access ends when the Gift is used up, expired, refunded or on hold; the counter refuses the link token of a protected Gift
 *  - Gifts shared before the release, email Gifts and Self Receive open as before; a missing migration switches the feature off
 * Run: node --test --experimental-test-module-mocks __tests__/giftReceiptCode.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const RC = await import('../services/lg.giftReceiptCode.service.js');
const { getReveal, getRevealTeaser } = await import('../controllers/lg.public.controller.js');
const { postReceiptCode, postRenewReceiptCode } = await import('../controllers/lg.giftReceiptCode.controller.js');
const { requireGiftLinkAccess } = await import('../middleware/requireGiftLinkAccess.js');
const { claimGiftInstance } = await import('../services/lg.reveal.service.js');
const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { lgCheckoutStatus } = await import('../controllers/lg.checkout.controller.js');
const { getGivenDetail } = await import('../controllers/lg.customer.controller.js');
const { getGiftInstanceForScan } = await import('../services/lg.scan.service.js');

const BUYER = 'cust-buyer';
const RECIPIENT = 'cust-recipient';
const DAY = 24 * 60 * 60 * 1000;

function res() {
  return { code: 200, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set(k, v) { if (typeof k === 'object') Object.assign(this.headers, k); else this.headers[k] = v; return this; }, end() { return this; } };
}
const call = async (handler, params, { headers = {}, body = {}, customer = null, ip = '10.0.0.9' } = {}) => {
  const r = res();
  await handler({ params, query: {}, body, headers, ip, customer, get: () => null }, r);
  return r;
};
const asViewer = (id, email = `${id}@stub.invalid`) => { db.client.auth.getUser = async () => ({ data: { user: { id, email } }, error: null }); return { authorization: 'Bearer stub' }; };
const enter = (token, code, opts = {}) => call(postReceiptCode, { secure_token: token }, { body: { code }, ...opts });
const codeRow = (id) => db.rows('gift_receipt_codes').find((r) => r.gift_instance_id === id);
const sessions = (id) => db.rows('gift_receipt_sessions').filter((r) => r.gift_instance_id === id);
const clearWait = () => { for (const r of db.rows('verification_rate_limits')) r.locked_until = null; };
const wrongCode = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

async function sharedGift(overrides = {}) {
  const g = seedInstance({ is_gift: true, delivery_mode: 'share', buyer_profile_id: BUYER, recipient_name: 'Sam', personal_message: 'Fijne verjaardag', secure_token: `${'c'.repeat(60)}${String(Math.random()).slice(2, 6)}`, ...overrides });
  const issued = await RC.issueReceiptCodeForPaidGift(g);
  return { g, code: issued?.code };
}

beforeEach(() => {
  db.reset(); emails.length = 0; seedBusiness(); RC.resetReceiptCodeAvailability();
  db.client.auth.getUser = async () => ({ data: { user: null }, error: { message: 'no session' } });
  db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid' }, { id: RECIPIENT, email: 'sam@stub.invalid' }]);
});

test('payment: a shared Gift gets one six-digit code, stored hashed + encrypted; a repeated notification keeps it; the guest receipt carries it', async () => {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'guest@stub.invalid', customer_name: 'Gast', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_rc', amount_cents: 5199, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', locale: 'nl', card_style: 'classic', is_gift: true, delivery_mode: 'share', recipient_name: 'Sam', service_fee_cents: 199, video_fee_cents: 0, amount_cents: 5199 }]);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const gift = db.rows('gift_instances').find((i) => i.payment_id === IDS.payment);
  const rows = db.rows('gift_receipt_codes').filter((r) => r.gift_instance_id === gift.id);
  assert.equal(rows.length, 1, 'one code, however often the notification comes');
  const mail = emails.filter((e) => e.name === 'sendLgGiftBuyerReceiptEmail');
  assert.equal(mail.length, 1);
  const code = mail[0].args.receiptCode;
  assert.match(code, /^\d{6}$/, 'a guest buyer gets the code in the receipt');
  assert.notEqual(code, gift.gift_code, 'separate from the redemption code');
  assert.ok(!JSON.stringify(rows[0]).includes(code), 'never stored in plain form');
  assert.equal(rows[0].code_hash, RC.hashReceiptCode(gift.id, 1, code));

  const status = await call(lgCheckoutStatus, { payment_id: IDS.payment });
  assert.equal(status.body.receipt_code.state, 'active');
  assert.equal(status.body.receipt_code.code, code, 'the thank-you page shows the same code');
  assert.equal(status.body.recipient_profile_id, undefined);
});

test('payment: a signed-in buyer sees the code in Given (not in the receipt); email Gifts and Self Receive get no code', async () => {
  const { issueReceiptCodeForPaidGift } = RC;
  const shared = seedInstance({ is_gift: true, delivery_mode: 'share', buyer_profile_id: BUYER });
  const email = seedInstance({ is_gift: true, delivery_mode: 'now', recipient_email: 'x@stub.invalid', buyer_profile_id: BUYER });
  const self = seedInstance({ is_gift: false, delivery_mode: 'now', buyer_profile_id: BUYER });
  const first = await issueReceiptCodeForPaidGift(shared);
  assert.match(first.code, /^\d{6}$/);
  assert.equal(await issueReceiptCodeForPaidGift(email), null);
  assert.equal(await issueReceiptCodeForPaidGift(self), null);
  assert.deepEqual(await issueReceiptCodeForPaidGift(shared), first, 'idempotent');

  const given = await call(getGivenDetail, { instanceId: shared.id }, { customer: { customerId: BUYER } });
  assert.equal(given.code, 200);
  assert.deepEqual([given.body.receipt_code.state, given.body.receipt_code.code, given.body.receipt_code.can_renew], ['active', first.code, true]);
  assert.equal(given.body.recipient_profile_id, undefined, 'the recipient account id stays private');
  const givenEmail = await call(getGivenDetail, { instanceId: email.id }, { customer: { customerId: BUYER } });
  assert.equal(givenEmail.body.receipt_code, null);
});

test('without the code the link gives nothing; a correct code opens this device only, and keeps it open on refresh', async () => {
  const { g, code } = await sharedGift();
  const teaser = await call(getRevealTeaser, { secure_token: g.secure_token });
  assert.deepEqual(teaser.body, { access: 'receipt_code', status: null, locale: 'nl' }, 'no names, message, card or status');
  assert.equal((await call(getReveal, { secure_token: g.secure_token })).code, 403);
  let passed = false;
  const blocked = res();
  await requireGiftLinkAccess({ params: { secure_token: g.secure_token }, headers: {} }, blocked, () => { passed = true; });
  assert.equal(passed, false);
  assert.equal(blocked.code, 403);
  assert.equal(blocked.body.error, 'receipt_code_required');

  const ok = await enter(g.secure_token, `${code.slice(0, 3)} ${code.slice(3)}`); // pasted with a space
  assert.equal(ok.code, 200);
  assert.ok(ok.body.access_token.length >= 40);
  assert.equal(ok.headers['Cache-Control'], 'no-store');
  const headers = { 'x-gift-access': ok.body.access_token };
  const open = await call(getRevealTeaser, { secure_token: g.secure_token }, { headers });
  assert.equal(open.body.status, 'delivered');
  assert.equal(open.body.personal_message, 'Fijne verjaardag');
  const full = await call(getReveal, { secure_token: g.secure_token }, { headers });
  assert.equal(full.code, 200);
  assert.ok(full.body.qr_code_base64, 'the recipient gets the QR after the code');
  const again = await call(getRevealTeaser, { secure_token: g.secure_token }, { headers });
  assert.equal(again.body.status, 'delivered', 'refresh keeps access');
  passed = false;
  await requireGiftLinkAccess({ params: { secure_token: g.secure_token }, headers }, res(), () => { passed = true; });
  assert.equal(passed, true);
  assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token })).body.access, 'receipt_code', 'another device needs the code');
  assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token }, { headers: { 'x-gift-access': 'made-up' } })).body.access, 'receipt_code');
  assert.ok(codeRow(g.id).verified_at, 'the first correct entry is recorded');
});

test('device access lasts 30 days and never beyond the Gift validity; afterwards the same code opens it again', async () => {
  const { g, code } = await sharedGift({ expires_at: new Date(Date.now() + 90 * DAY).toISOString() });
  const ok = await enter(g.secure_token, code);
  const days = (new Date(ok.body.expires_at).getTime() - Date.now()) / DAY;
  assert.ok(days > 29.9 && days <= 30, `30 days (${days})`);
  sessions(g.id)[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token }, { headers: { 'x-gift-access': ok.body.access_token } })).body.access, 'receipt_code');
  const again = await enter(g.secure_token, code);
  assert.equal(again.code, 200, 'the still valid code works again');

  const short = await sharedGift({ expires_at: new Date(Date.now() + 5 * DAY).toISOString() });
  const s = await enter(short.g.secure_token, short.code);
  assert.ok(new Date(s.body.expires_at).getTime() <= new Date(short.g.expires_at).getTime(), 'capped at the Gift expiry');
});

test('five wrong tries -> a 15 minute wait (even for the right code); generic errors; a bad format costs nothing', async () => {
  const { g, code } = await sharedGift();
  assert.equal((await enter(g.secure_token, '12')).body.error, 'invalid_format');
  for (let i = 1; i <= 4; i += 1) {
    const r = await enter(g.secure_token, wrongCode(code));
    assert.deepEqual([r.code, r.body.error], [401, 'invalid_code'], `try ${i}`);
    assert.equal(r.body.attempts_left, 5 - i);
  }
  const fifth = await enter(g.secure_token, wrongCode(code));
  assert.deepEqual([fifth.code, fifth.body.error, fifth.body.retry_after_seconds], [429, 'too_many_attempts', 900]);
  const during = await enter(g.secure_token, code);
  assert.equal(during.code, 429, 'the right code waits too');
  clearWait();
  assert.equal((await enter(g.secure_token, code)).code, 200, 'after the wait the right code opens it');
});

test('a larger number of wrong tries locks the code until the sender makes a New code', async () => {
  const { g, code } = await sharedGift();
  let last;
  for (let i = 0; i < RC.RECEIPT_CODE_MAX_FAILED; i += 1) { clearWait(); last = await enter(g.secure_token, wrongCode(code)); }
  assert.deepEqual([last.code, last.body.error], [423, 'code_locked']);
  clearWait();
  assert.equal((await enter(g.secure_token, code)).code, 423, 'even the right code');
  const sender = await RC.receiptCodeForSender({ ...g, recipient_profile_id: null });
  assert.deepEqual([sender.state, sender.code], ['locked', null]);
  assert.ok(db.rows('audit_events').some((e) => e.action === 'receipt_code_locked' && e.entity_id === g.id && !JSON.stringify(e).includes(code)));
  const renewed = await call(postRenewReceiptCode, { instanceId: g.id }, { customer: { customerId: BUYER } });
  assert.equal(renewed.code, 200);
  assert.equal((await enter(g.secure_token, renewed.body.receipt_code.code)).code, 200, 'the new code opens it');
});

test('New code: the old code and every device session stop working; link, balance and validity stay', async () => {
  const { g, code } = await sharedGift();
  const a = await enter(g.secure_token, code);
  const b = await enter(g.secure_token, code);
  assert.equal(sessions(g.id).length, 2);
  assert.deepEqual([(await RC.receiptCodeForSender({ ...g, recipient_profile_id: null })).state], ['opened'], 'after opening the sender no longer sees the code');
  const before = { ...db.rows('gift_instances').find((i) => i.id === g.id) };

  assert.equal((await call(postRenewReceiptCode, { instanceId: g.id }, { customer: { customerId: 'someone-else' } })).code, 404, 'only the sender');
  const renewed = await call(postRenewReceiptCode, { instanceId: g.id }, { customer: { customerId: BUYER } });
  assert.equal(renewed.code, 200);
  const fresh = renewed.body.receipt_code.code;
  assert.match(fresh, /^\d{6}$/);
  assert.equal(codeRow(g.id).version, 2);
  for (const token of [a.body.access_token, b.body.access_token]) {
    assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token }, { headers: { 'x-gift-access': token } })).body.access, 'receipt_code', 'every device session ended');
  }
  if (fresh !== code) assert.equal((await enter(g.secure_token, code)).code, 401, 'the old code no longer works');
  assert.equal((await enter(g.secure_token, fresh)).code, 200);
  const after = db.rows('gift_instances').find((i) => i.id === g.id);
  assert.deepEqual([after.secure_token, after.balance_cents, after.expires_at, after.gift_code], [before.secure_token, before.balance_cents, before.expires_at, before.gift_code]);
  assert.ok(db.rows('audit_events').some((e) => e.action === 'receipt_code_renewed' && !JSON.stringify(e).includes(fresh)));
});

test('claim needs a code session; once saved only the owner gets the Gift through the link, and New code / code entry are refused', async () => {
  const { g, code } = await sharedGift();
  assert.equal((await claimGiftInstance(g.secure_token, RECIPIENT, 'sam@stub.invalid')).outcome, 'receipt_code_required');
  const ok = await enter(g.secure_token, code);
  assert.equal((await claimGiftInstance(g.secure_token, RECIPIENT, 'sam@stub.invalid', { accessToken: ok.body.access_token })).outcome, 'claimed');
  assert.ok(sessions(g.id).every((s) => s.revoked_at), 'saving ends the guest sessions');

  const guest = await call(getRevealTeaser, { secure_token: g.secure_token }, { headers: { 'x-gift-access': ok.body.access_token } });
  assert.deepEqual(guest.body, { access: 'owner_only', status: null, locale: 'nl' }, 'signed out: nothing');
  const other = await call(getReveal, { secure_token: g.secure_token }, { headers: asViewer('cust-other') });
  assert.deepEqual([other.code, other.body.error], [403, 'owner_only'], 'another account: nothing');
  const owner = await call(getReveal, { secure_token: g.secure_token }, { headers: asViewer(RECIPIENT, 'sam@stub.invalid') });
  assert.equal(owner.code, 200);
  assert.ok(owner.body.qr_code_base64, 'the owner sees everything');
  const sender = await call(getReveal, { secure_token: g.secure_token }, { headers: asViewer(BUYER, 'buyer@stub.invalid') });
  assert.equal(sender.code, 200);
  assert.equal(sender.body.qr_code_base64, null, 'the sender still never gets the QR');
  assert.equal(sender.body.sender_view, true);

  assert.equal((await call(postRenewReceiptCode, { instanceId: g.id }, { customer: { customerId: BUYER } })).body.error, 'already_saved');
  assert.equal((await enter(g.secure_token, code)).code, 409);
  assert.equal((await RC.receiptCodeForSender({ ...g, recipient_profile_id: RECIPIENT })).state, 'saved');
});

test('ownership rule also covers an email Gift saved to an account; an unsaved email Gift opens as before', async () => {
  const mail = seedInstance({ is_gift: true, delivery_mode: 'now', recipient_email: 'sam@stub.invalid', buyer_profile_id: BUYER, secure_token: 'e'.repeat(64) });
  assert.equal((await call(getRevealTeaser, { secure_token: mail.secure_token })).body.status, 'delivered');
  db.rows('gift_instances').find((i) => i.id === mail.id).recipient_profile_id = RECIPIENT;
  assert.equal((await call(getRevealTeaser, { secure_token: mail.secure_token })).body.access, 'owner_only');
  assert.equal((await call(getRevealTeaser, { secure_token: mail.secure_token }, { headers: asViewer(RECIPIENT, 'sam@stub.invalid') })).body.status, 'delivered');
});

test('guest access ends when the Gift is on hold, used up, expired or refunded', async () => {
  for (const change of [{ refund_lock: 'pending' }, { refund_lock: 'chargeback' }, { status: 'redeemed', balance_cents: 0 }, { status: 'expired' }, { status: 'refunded' }]) {
    const { g, code } = await sharedGift();
    const ok = await enter(g.secure_token, code);
    Object.assign(db.rows('gift_instances').find((i) => i.id === g.id), change);
    const teaser = await call(getRevealTeaser, { secure_token: g.secure_token }, { headers: { 'x-gift-access': ok.body.access_token } });
    if (change.refund_lock) assert.equal(teaser.body.access, 'receipt_code', 'on hold: closed');
    else assert.equal(teaser.body.access, undefined, `${change.status}: only the read-only status screen`);
    const full = await call(getReveal, { secure_token: g.secure_token }, { headers: { 'x-gift-access': ok.body.access_token } });
    assert.ok(!full.body?.qr_code_base64, 'never a QR');
    assert.equal((await enter(g.secure_token, code)).code, 410, 'the code no longer opens it');
    assert.equal((await call(postRenewReceiptCode, { instanceId: g.id }, { customer: { customerId: BUYER } })).body.error, 'gift_unavailable');
  }
});

test('Gifts shared before the release open with the link; the sender can turn the code on with New code', async () => {
  const legacy = seedInstance({ is_gift: true, delivery_mode: 'share', buyer_profile_id: BUYER, secure_token: 'd'.repeat(64) });
  assert.equal((await call(getRevealTeaser, { secure_token: legacy.secure_token })).body.status, 'delivered');
  assert.equal((await RC.receiptCodeForSender({ ...legacy, recipient_profile_id: null })).state, 'none');
  assert.equal((await enter(legacy.secure_token, '123456')).code, 404, 'no code to enter');
  assert.equal(await RC.ensureReceiptCodeOnRetry({ ...legacy, created_at: '2026-11-01T00:00:00Z' }), null, 'an old Gift never gets a code from a repeated notification');
  const renewed = await call(postRenewReceiptCode, { instanceId: legacy.id }, { customer: { customerId: BUYER } });
  assert.equal(renewed.code, 200);
  assert.equal((await call(getRevealTeaser, { secure_token: legacy.secure_token })).body.access, 'receipt_code');
  assert.equal((await enter(legacy.secure_token, renewed.body.receipt_code.code)).code, 200);
});

test('counter: the link token alone no longer redeems a protected or saved Gift; QR and Gift code still do', async () => {
  const { g } = await sharedGift({ secure_token: 'a'.repeat(64) });
  assert.equal(await getGiftInstanceForScan(g.secure_token), null);
  assert.equal((await getGiftInstanceForScan(g.gift_code))?.id, g.id);
  assert.equal((await getGiftInstanceForScan(g.redemption_token))?.id, g.id);
  const legacy = seedInstance({ is_gift: true, delivery_mode: 'share', secure_token: 'b'.repeat(64) });
  assert.equal((await getGiftInstanceForScan(legacy.secure_token))?.id, legacy.id, 'a Gift without a code: unchanged (#70)');
  const saved = seedInstance({ is_gift: true, delivery_mode: 'now', recipient_profile_id: RECIPIENT, secure_token: 'f'.repeat(64) });
  assert.equal(await getGiftInstanceForScan(saved.secure_token), null);
});

test('migration 266 not applied: no code is issued and shared Gifts open as before', async () => {
  RC.resetReceiptCodeAvailability();
  db.failNext.gift_receipt_codes = { select: { code: 'PGRST205', message: "Could not find the table 'public.gift_receipt_codes' in the schema cache" } };
  const g = seedInstance({ is_gift: true, delivery_mode: 'share', buyer_profile_id: BUYER, secure_token: '9'.repeat(64) });
  assert.equal(await RC.issueReceiptCodeForPaidGift(g), null);
  assert.equal((await call(getRevealTeaser, { secure_token: g.secure_token })).body.status, 'delivered');
  assert.equal(await RC.receiptCodeForSender({ ...g, recipient_profile_id: null }), null);
});
