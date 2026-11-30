/**
 * A2 email audit: who gets which email, when, and how often. lib/email.js is a recorder here (voucherHarness), so a test counts what would
 * have been sent. What the emails say is covered by a2.emailRender.test.js.
 * Run: node --test --experimental-test-module-mocks __tests__/a2.emailTriggers.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { sendUnopenedGiftReminders } = await import('../jobs/lgUnopenedReminder.js');
const { deliverScheduledGifts } = await import('../jobs/lgScheduledDelivery.js');
const { sendReviewInvites } = await import('../jobs/lgReviewInvites.js');
const { sendBusinessUpdateDigests } = await import('../jobs/lgBusinessUpdateDigest.js');
const { redeemGiftInstance } = await import('../services/lg.scan.service.js');
const { notifyOnboardingEvent } = await import('../services/onboardingNotifications.service.js');
const { getReveal } = await import('../controllers/lg.public.controller.js');

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const sentAs = (name) => emails.filter((e) => e.name === name);
const tick = () => new Promise((r) => setTimeout(r, 25));

function paidOrder(intent = {}) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'buyer@stub.invalid', customer_name: 'Ben Koper', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_a', amount_cents: 5199, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', is_gift: true, recipient_name: 'Sophie', recipient_email: 'recipient@stub.invalid', delivery_mode: 'now', occasion: 'Birthday', service_fee_cents: 199, video_fee_cents: 0, sender_name: 'Oma', ...intent }]);
}
const webhook = (status = 'paid') => handleLgGiftWebhook({ paymentRowId: IDS.payment, status, metadata: {} });

const unopened = (over = {}) => seedInstance({ is_gift: true, delivery_mode: 'now', recipient_email: 'recipient@stub.invalid', recipient_name: 'Sophie', buyer_name: 'Ben', occasion: 'Get well', delivered_at: ago(4), revealed_at: null, reminder_sent_at: null, ...over });

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

// ── routing and payment ──────────────────────────────────────────────────────

test('verified payment: receipt only to the buyer, G01 only to the recipient, with the card sender and saved occasion', async () => {
  paidOrder();
  await webhook();
  const [receipt] = sentAs('sendLgGiftBuyerReceiptEmail');
  const [first] = sentAs('sendLgGiftReceivedEmail');
  assert.equal(receipt.args.to, 'buyer@stub.invalid');
  assert.equal(first.args.to, 'recipient@stub.invalid');
  assert.equal(first.args.senderName, 'Oma');
  assert.equal(first.args.occasion, 'Birthday');
  assert.equal(first.args.giftTitle, undefined);
  assert.equal(sentAs('sendLgGiftBuyerReceiptEmail').length, 1);
});

test('receipt lines come from the order itself: Gift, card fee, video, total', async () => {
  paidOrder({ video_fee_cents: 99 });
  db.rows('payments')[0].amount_cents = 5298;
  await webhook();
  const { args } = sentAs('sendLgGiftBuyerReceiptEmail')[0];
  assert.equal(args.giftAmountCents + args.cardFeeCents + args.videoFeeCents, args.amountCents);
  assert.deepEqual([args.giftAmountCents, args.cardFeeCents, args.videoFeeCents], [5000, 199, 99]);
});

test('self-share: no recipient email, even if an address got onto the intent', async () => {
  paidOrder({ delivery_mode: 'share', recipient_email: 'recipient@stub.invalid' });
  await webhook();
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 0);
  assert.equal(sentAs('sendLgGiftBuyerReceiptEmail').length, 1);
});

test('scheduled: nothing to the recipient at payment; the job sends it when due, once', async () => {
  paidOrder({ delivery_mode: 'scheduled', scheduled_at: ago(-1) });
  await webhook();
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 0);
  assert.equal((await deliverScheduledGifts()).delivered, 0, 'not due yet');
  Object.assign(db.rows('gift_instances')[0], { scheduled_at: ago(0.01), delivery_attempts: 0 });
  await Promise.all([deliverScheduledGifts(), deliverScheduledGifts()]);
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 1);
  assert.equal(sentAs('sendLgGiftReceivedEmail')[0].args.occasion, 'Birthday');
});

test('failed, canceled, expired: no receipt, no recipient email', async () => {
  paidOrder();
  for (const status of ['failed', 'canceled', 'expired']) await webhook(status);
  assert.equal(emails.length, 0);
});

test('Mollie retries and concurrent webhooks: one receipt, one G01', async () => {
  paidOrder();
  await Promise.all([webhook(), webhook(), webhook()]);
  await webhook();
  assert.equal(sentAs('sendLgGiftBuyerReceiptEmail').length, 1);
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 1);
});

test('a scheduled Gift with a refund open is not delivered', async () => {
  seedInstance({ is_gift: true, status: 'scheduled', delivery_mode: 'scheduled', recipient_email: 'r@stub.invalid', scheduled_at: ago(0.01), delivery_attempts: 0, refund_lock: 'pending' });
  await deliverScheduledGifts();
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 0);
});

test('a database error after the scheduled email went out does not count as a failed send', async () => {
  const g = seedInstance({ is_gift: true, status: 'scheduled', delivery_mode: 'scheduled', recipient_email: 'r@stub.invalid', scheduled_at: ago(0.01), delivery_attempts: 0 });
  const realFrom = db.client.from;
  let updates = 0;
  db.client.from = (t) => {
    const q = realFrom(t);
    if (t !== 'gift_instances') return q;
    const update = q.update.bind(q);
    q.update = (p) => { if (p.status === 'delivered' && updates++ === 0) db.failNext.gift_instances = { update: { message: 'db down' } }; return update(p); };
    return q;
  };
  const result = await deliverScheduledGifts();
  db.client.from = realFrom;
  assert.equal(result.delivered, 1, 'the retry of the write succeeded');
  assert.equal(db.rows('gift_instances').find((r) => r.id === g.id).status, 'delivered');
  assert.equal(sentAs('sendLgGiftReceivedEmail').length, 1);
});

// ── reminder ─────────────────────────────────────────────────────────────────

test('G02: goes to the recipient with the saved occasion and the name on the Gift, once', async () => {
  unopened({ sender_name: 'Oma' });
  await sendUnopenedGiftReminders();
  await sendUnopenedGiftReminders();
  const sent = sentAs('sendLgUnopenedGiftReminderEmail');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].args.occasion, 'Get well');
  assert.equal(sent[0].args.senderName, 'Oma');
});

test('G02 stops after open, refund, open refund, delivery failure, expiry; skips shared and self-purchased Gifts', async () => {
  unopened({ revealed_at: ago(1) });
  unopened({ status: 'refunded' });
  unopened({ refund_lock: 'pending' });
  unopened({ refund_lock: 'failed' });
  unopened({ status: 'delivery_failed' });
  unopened({ status: 'cancelled' });
  unopened({ expires_at: ago(1) });
  unopened({ delivery_mode: 'share', recipient_email: null });
  unopened({ is_gift: false, recipient_email: null });
  unopened({ delivered_at: ago(1) }); // too soon
  unopened({ delivered_at: ago(40) }); // too old: a first run must not remind the whole backlog
  await sendUnopenedGiftReminders();
  assert.equal(sentAs('sendLgUnopenedGiftReminderEmail').length, 0);
});

test('G02: two overlapping runs send it once', async () => {
  unopened();
  await Promise.all([sendUnopenedGiftReminders(), sendUnopenedGiftReminders(), sendUnopenedGiftReminders()]);
  assert.equal(sentAs('sendLgUnopenedGiftReminderEmail').length, 1);
});

test('G02: a Gift opened between the query and the claim is not reminded', async () => {
  const g = unopened();
  const realFrom = db.client.from;
  db.client.from = (t) => { const q = realFrom(t); const u = q.update.bind(q); q.update = (p) => { if ('reminder_sent_at' in p) db.rows('gift_instances').find((r) => r.id === g.id).revealed_at = ago(0); return u(p); }; return q; };
  await sendUnopenedGiftReminders();
  db.client.from = realFrom;
  assert.equal(sentAs('sendLgUnopenedGiftReminderEmail').length, 0);
});

test('G02: a failed send gives the claim back and the next sweep sends it', async () => {
  const g = unopened();
  emails.failNext = 'sendLgUnopenedGiftReminderEmail';
  await sendUnopenedGiftReminders();
  assert.equal(db.rows('gift_instances').find((r) => r.id === g.id).reminder_sent_at, null);
  await sendUnopenedGiftReminders();
  assert.equal(sentAs('sendLgUnopenedGiftReminderEmail').length, 1);
});

// ── review ───────────────────────────────────────────────────────────────────

const redeemOffer = (over) => { const g = seedInstance({ type: 'offer', is_gift: true, recipient_email: 'recipient@stub.invalid', recipient_name: 'Sophie', ...over }); return { g, run: () => redeemGiftInstance({ gift_id_public: g.gift_code, locationId: IDS.location, device: 'test' }) }; };
const ageReviews = (days = 2) => db.rows('gift_reviews').forEach((r) => { r.created_at = ago(days); if (r.invite_due_at) r.invite_due_at = ago(days); });

test('F01: nothing at purchase or at the redemption itself; sent after the delay, to the holder, once', async () => {
  paidOrder();
  await webhook();
  assert.equal(sentAs('sendLgReviewInviteEmail').length, 0, 'purchase');

  const { run } = redeemOffer();
  assert.equal((await run()).result, 'success');
  await tick();
  assert.equal(sentAs('sendLgReviewInviteEmail').length, 0, 'at redemption');
  assert.equal(db.rows('gift_reviews').length, 1);
  assert.equal(db.rows('gift_reviews')[0].invite_sent_at ?? null, null);

  await sendReviewInvites();
  assert.equal(sentAs('sendLgReviewInviteEmail').length, 0, 'before the delay');

  ageReviews();
  await Promise.all([sendReviewInvites(), sendReviewInvites()]);
  await sendReviewInvites();
  const sent = sentAs('sendLgReviewInviteEmail');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].args.to, 'recipient@stub.invalid');
  assert.equal(sent[0].args.locationName, 'Bistro Noor');
});

test('F01 (client answer 5): an invite after the 1st partial use, none after the 2nd, again after the 3rd; a submitted review stops it', async () => {
  const g = seedInstance({ is_gift: true, recipient_email: 'r@stub.invalid' });
  const use = async () => { await redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents: 1000, locationId: IDS.location, device: 'test' }); await tick(); };
  await use();
  assert.equal(db.rows('gift_reviews').length, 1, 'the 1st partial use queues the invitation');
  ageReviews();
  assert.equal((await sendReviewInvites()).sent, 1);

  await use();
  ageReviews();
  assert.equal((await sendReviewInvites()).sent, 0, 'no invitation after the 2nd use');

  await use();
  assert.equal(db.rows('gift_reviews').length, 1, 'still one review row per Gift');
  assert.equal(db.rows('gift_reviews')[0].invite_sent_at, null, 'the 3rd use re-arms it');
  ageReviews();
  assert.equal((await sendReviewInvites()).sent, 1);
  assert.equal(sentAs('sendLgReviewInviteEmail').length, 2);

  await use();
  await use(); // the 5th
  db.rows('gift_reviews')[0].submitted_at = ago(0);
  ageReviews();
  assert.equal((await sendReviewInvites()).sent, 0, 'a submitted review stops it');
});

test('F01: once the holder reviewed this business, a Gift of theirs there gets no invitation', async () => {
  const first = redeemOffer();
  await first.run();
  await tick();
  db.rows('gift_reviews')[0].submitted_at = ago(0);
  const second = redeemOffer();
  await second.run();
  await tick();
  assert.equal(db.rows('gift_reviews').length, 2);
  ageReviews();
  assert.equal((await sendReviewInvites()).sent, 0);
});

test('F01: a failed send gives the claim back and the next sweep sends it', async () => {
  const { run } = redeemOffer();
  await run();
  await tick();
  ageReviews();
  emails.failNext = 'sendLgReviewInviteEmail';
  assert.equal((await sendReviewInvites()).failed, 1);
  assert.equal(db.rows('gift_reviews')[0].invite_sent_at, null);
  assert.equal((await sendReviewInvites()).sent, 1);
});

test('F01: an invite past its maximum age is dropped; a Gift no longer redeemed gets none', async () => {
  const { run } = redeemOffer();
  await run();
  await tick();
  ageReviews(30);
  assert.equal((await sendReviewInvites()).sent, 0);
  ageReviews();
  db.rows('gift_instances').at(-1).status = 'refunded';
  assert.equal((await sendReviewInvites()).sent, 0);
});

test('a shared Gift: the buyer is not sent the review invite or the balance of what the holder spent', async () => {
  const { run } = redeemOffer({ delivery_mode: 'share', recipient_email: null, buyer_email: 'buyer@stub.invalid' });
  await run();
  await tick();
  ageReviews();
  await sendReviewInvites();
  assert.equal(sentAs('sendLgReviewInviteEmail').length, 0);

  const v = seedInstance({ is_gift: true, delivery_mode: 'share', recipient_email: null, buyer_email: 'buyer@stub.invalid' });
  await redeemGiftInstance({ gift_id_public: v.gift_code, amount_cents: 1000, locationId: IDS.location, device: 'test' });
  await tick();
  assert.equal(sentAs('sendLgGiftBalanceEmail').length, 0);
});

test('a holder who saved a shared Gift to their account is reached there; a Gift for yourself reaches the buyer', async () => {
  db.seed('profiles', [{ id: 'holder', email: 'holder@stub.invalid' }]);
  const v = seedInstance({ is_gift: true, delivery_mode: 'share', recipient_email: null, recipient_profile_id: 'holder' });
  const own = seedInstance({ is_gift: false, recipient_email: null, buyer_email: 'self@stub.invalid' });
  await redeemGiftInstance({ gift_id_public: v.gift_code, amount_cents: 1000, locationId: IDS.location, device: 'test' });
  await redeemGiftInstance({ gift_id_public: own.gift_code, amount_cents: 1000, locationId: IDS.location, device: 'test' });
  await tick();
  assert.deepEqual(sentAs('sendLgGiftBalanceEmail').map((e) => e.args.to).sort(), ['holder@stub.invalid', 'self@stub.invalid']);
});

test('redemption: Value reports the amount and balance; Offer no amount and no balance email', async () => {
  db.seed('lg_notification_preferences', [{ partner_id: IDS.partner, gift_redeemed: true }]);
  db.rows('partners')[0].email = 'owner@stub.invalid';
  const v = seedInstance({ is_gift: true, recipient_email: 'r@stub.invalid' });
  await redeemGiftInstance({ gift_id_public: v.gift_code, amount_cents: 1500, locationId: IDS.location, device: 'test' });
  const { run } = redeemOffer();
  await run();
  await tick();
  const [balance] = sentAs('sendLgGiftBalanceEmail');
  assert.equal(balance.args.usedCents, 1500);
  assert.equal(balance.args.remainingCents, 3500);
  assert.equal(sentAs('sendLgGiftBalanceEmail').length, 1, 'no balance email for an Offer');
  assert.deepEqual(sentAs('sendLgGiftRedeemedEmail').map((e) => e.args.redeemedAmountCents), [1500, null]);
});

// ── reveal ───────────────────────────────────────────────────────────────────

const res = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

test('reveal: the first open sends one "enjoy" email, an Offer without a value; a repeat sends none', async () => {
  const g = seedInstance({ type: 'offer', is_gift: true, recipient_email: 'r@stub.invalid', buyer_name: 'Ben', delivered_at: ago(1), secure_token: 'tok-a' });
  await getReveal({ params: { secure_token: g.secure_token }, headers: {} }, res());
  await tick();
  await getReveal({ params: { secure_token: g.secure_token }, headers: {} }, res());
  await tick();
  const sent = sentAs('sendLgGiftRevealedEmail');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].args.valueCents, null);
});

test('reveal: no "enjoy your Gift" for a Gift with a refund open', async () => {
  const g = seedInstance({ is_gift: true, recipient_email: 'r@stub.invalid', buyer_name: 'Ben', delivered_at: ago(1), secure_token: 'tok-b', refund_lock: 'pending' });
  await getReveal({ params: { secure_token: g.secure_token }, headers: {} }, res());
  await tick();
  assert.equal(sentAs('sendLgGiftRevealedEmail').length, 0);
});

// ── onboarding ───────────────────────────────────────────────────────────────

test('onboarding: a repeated event for the same revision is one email; a new revision is a new one', async () => {
  db.rows('partners')[0].profile_id = 'owner-profile';
  db.rows('partners')[0].email = 'owner@stub.invalid';
  const seen = new Set();
  const realFrom = db.client.from;
  db.client.from = (t) => {
    const q = realFrom(t);
    if (t !== 'activities') return q;
    const insert = q.insert.bind(q);
    q.insert = (p) => { if (seen.has(p.dedup_key)) db.failNext.activities = { insert: { code: '23505', message: 'dup' } }; seen.add(p.dedup_key); return insert(p); };
    return q;
  };
  await notifyOnboardingEvent(IDS.partner, 'live', { revision: 1 });
  await notifyOnboardingEvent(IDS.partner, 'live', { revision: 1 });
  await notifyOnboardingEvent(IDS.partner, 'paid', { revision: 1 });
  await notifyOnboardingEvent(IDS.partner, 'changes_required', { revision: 1, note: 'Echte feedback' });
  await notifyOnboardingEvent(IDS.partner, 'changes_required', { revision: 2, note: 'Nog een keer' });
  db.client.from = realFrom;
  const sent = sentAs('sendLgOnboardingStatusEmail');
  assert.deepEqual(sent.map((e) => e.args.event), ['live', 'paid', 'changes_required', 'changes_required']);
  assert.equal(sent[2].args.note, 'Echte feedback');
  assert.equal(sent[0].args.to, 'owner@stub.invalid');
});

// ── digests ──────────────────────────────────────────────────────────────────

test('business-update digest: overlapping runs send one email; a failed send frees the rows', async () => {
  db.rows('partners')[0].email = 'owner@stub.invalid';
  db.seed('business_update_queue', [{ id: 'u1', partner_id: IDS.partner, entity_type: 'location', field_changes: {}, notified_at: null, created_at: ago(1), updated_at: ago(1) }]);
  await Promise.all([sendBusinessUpdateDigests(), sendBusinessUpdateDigests()]);
  assert.equal(sentAs('sendLgBusinessUpdateEmail').length, 1);

  db.seed('business_update_queue', [{ id: 'u2', partner_id: IDS.partner, entity_type: 'location', field_changes: {}, notified_at: null, created_at: ago(1), updated_at: ago(1) }]);
  emails.failNext = 'sendLgBusinessUpdateEmail';
  await sendBusinessUpdateDigests();
  assert.equal(db.rows('business_update_queue').find((r) => r.id === 'u2').notified_at, null);
  await sendBusinessUpdateDigests();
  assert.equal(sentAs('sendLgBusinessUpdateEmail').length, 2);
});
