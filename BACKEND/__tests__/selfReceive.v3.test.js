/**
 * Self Receive checkout V3 (client brief, 3 Dec 2026): Step 3 offers an optional Invitation that the buyer shares after payment.
 *  - Pay: a Self Receive Invitation needs no Reveal recipient (nobody is emailed); a complete draft + an account are still required.
 *  - Paid: the buyer keeps the Gift; the invitation is created once, linked to the buyer's own Gift, active and shareable; no Reveal email;
 *    the confirmation page gets the invitation link for the buyer only; the public invitation carries no Gift credential.
 *  - Failed / cancelled: no Gift, no invitation; the saved draft stays on the checkout for a retry.
 *  - Mode switching: a draft is stamped with the purchase mode it was saved in; a Self Receive draft never becomes the invitation of a Gift
 *    paid as Send as a Gift, and the other way round.
 * Run: node --test --experimental-test-module-mocks __tests__/selfReceive.v3.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const GI = await import('../services/lg.giftInvitation.service.js');
const flow = await import('../services/lg.purchaseFlow.service.js');
const I = await import('../services/lg.invites.service.js');
const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { updateCheckoutIntent, payCheckoutIntent, lgCheckoutStatus } = await import('../controllers/lg.checkout.controller.js');

const BUYER = 'cust-buyer';
const NOW = new Date('2026-12-04T10:00:00Z');
const call = async (handler, params, body = {}) => {
  const res = { code: 200, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set(k, v) { this.headers[k] = v; return this; }, end() { return this; } };
  await handler({ params, query: {}, body, headers: {}, get: () => null }, res);
  return res;
};
const DRAFT = {
  format_key: 'samen_tafelen', locale: 'nl', title: 'Samen tafelen',
  front: { mode: 'color', bg_color: '#F3E7D7', photo_url: null, lines: [{ text: 'Samen', font: 'script', size: 40, color: '#3A1F1D' }] },
  message: 'Ik neem je mee uit eten', sender_name: 'Clement', event_date: '', start_time: '', end_time: '',
  address: '', lat: null, lng: null, place_name: '', location_note: '', emoji: null, rsvp_enabled: true, rsvp_deadline: '', rsvp_allow_guests: false,
};
const SELF_INVITE = { is_gift: false, personalisation_mode: 'editor', card_enabled: true, card_copy: null, personal_message: null, card_type: 'invitation', invitation_draft: { ...DRAFT, scope: 'self' } };
const revealMails = () => emails.filter((e) => e.name === 'sendLgRevealShareEmail');
const issued = () => db.rows('gift_instances').filter((i) => i.payment_id === IDS.payment);

function seedOrder(intent, paymentStatus = 'pending') {
  db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid', name: 'Clement' }]);
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: paymentStatus, customer_email: 'buyer@stub.invalid', customer_name: 'Clement', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_v3', amount_cents: 5199, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', locale: 'nl', card_style: 'classic', buyer_email: 'buyer@stub.invalid', service_fee_cents: 199, video_fee_cents: 0, amount_cents: 5199, delivery_mode: 'now', ...intent }]);
}

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

test('scope: a saved draft is stamped with the purchase mode; it only counts for that mode (an unstamped draft counts for either)', async () => {
  db.seed('lg_checkout_intents', [{ id: 'i1', status: 'open', is_gift: false }]);
  await GI.saveIntentCardType('i1', { card_type: 'invitation', invitation_draft: DRAFT }, false);
  const row = () => db.rows('lg_checkout_intents').find((x) => x.id === 'i1');
  assert.equal(row().invitation_draft.scope, 'self');
  assert.equal((await GI.cardTypeFields('i1')).invitation_scope, 'self');
  await GI.saveIntentCardType('i1', { card_type: 'invitation', invitation_draft: DRAFT }, true);
  assert.equal(row().invitation_draft.scope, 'gift');
  assert.equal(GI.draftMatchesMode({ scope: 'self' }, false), true);
  assert.equal(GI.draftMatchesMode({ scope: 'self' }, true), false);
  assert.equal(GI.draftMatchesMode({ scope: 'gift' }, false), false);
  assert.equal(GI.draftMatchesMode({}, true), true, 'a draft from before V3 has no stamp');
  assert.equal(GI.effectiveCardType({ card_type: 'invitation', invitation_draft: { scope: 'self' } }, true), null);
  assert.equal(GI.effectiveCardType({ card_type: 'card', invitation_draft: { scope: 'self' } }, true), 'card');
});

test('PATCH: a Self Receive Invitation keeps no Reveal recipient; the draft is stamped self, switching to Send as a Gift re-stamps it', async () => {
  db.seed('lg_checkout_intents', [{ id: 'int-v3', gift_template_id: IDS.gift, status: 'open', locale: 'nl', is_gift: false, reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' }]);
  const patch = (body) => call(updateCheckoutIntent, { intent_id: 'int-v3' }, { gift_id: IDS.gift, is_gift: false, locale: 'nl', delivery_mode: 'now', ...body });
  const row = () => db.rows('lg_checkout_intents').find((i) => i.id === 'int-v3');
  const r = await patch({ personalisation_mode: 'editor', card_enabled: true, card_type: 'invitation', invitation_draft: DRAFT, reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' });
  assert.equal(r.code, 200);
  assert.equal(r.body.invitation_scope, 'self');
  assert.equal(r.body.card_type, 'invitation');
  assert.deepEqual([row().reveal_recipient_name ?? null, row().reveal_recipient_email ?? null], [null, null], 'no Reveal email for an invitation');
  // the same order continued as Send as a Gift with its own invitation: that draft is stamped 'gift'
  await patch({ is_gift: true, delivery_mode: 'share', recipient_name: 'Sanne', personalisation_mode: 'editor', card_enabled: true, card_type: 'invitation', invitation_draft: DRAFT });
  assert.equal(row().invitation_draft.scope, 'gift');
  await patch({ personalisation_mode: 'editor', card_enabled: true, card_type: 'invitation', invitation_draft: DRAFT });
  assert.equal(row().invitation_draft.scope, 'self');
  // Remove on Step 3: back to a purchase without Gift Reveal, the draft is gone
  await patch({ personalisation_mode: 'none', card_enabled: false, card_type: null, invitation_draft: null });
  assert.equal(row().card_type, null);
  assert.equal(row().invitation_draft, null);
});

test('pay: a Self Receive Invitation passes without a Reveal recipient; an incomplete draft or a draft of the other mode is handled', async () => {
  db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid' }]);
  const base = { gift_template_id: IDS.gift, status: 'open', locale: 'nl', buyer_email: 'buyer@stub.invalid', occasion: 'Any occasion', delivery_mode: 'now', amount_cents: 5199, service_fee_cents: 199, video_fee_cents: 0 };
  db.seed('lg_checkout_intents', [
    { id: 'p1', ...base, ...SELF_INVITE },
    { id: 'p2', ...base, ...SELF_INVITE, invitation_draft: { ...DRAFT, scope: 'self', front: { ...DRAFT.front, lines: [{ text: ' ' }] } } },
  ]);
  const ok = await call(payCheckoutIntent, { intent_id: 'p1' }, { method: 'ideal' });
  assert.notEqual(ok.body?.error, 'reveal_recipient_required');
  assert.equal(ok.body?.error, 'Payment initiation failed', `past every check to Mollie (${ok.code} ${JSON.stringify(ok.body)})`);
  const incomplete = await call(payCheckoutIntent, { intent_id: 'p2' }, { method: 'ideal' });
  assert.equal(incomplete.body.error, 'invitation_incomplete');
  // the same intent switched to Send as a Gift: the Self Receive draft is not this order's invitation (nothing to check)
  assert.equal(await GI.invitationMissing({ intent: { id: 'p2', is_gift: true, buyer_email: 'buyer@stub.invalid' }, mode: 'editor', cardEnabled: true }), null);
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'editor', cardEnabled: true, recipient: { available: true }, invitation: true }), null);
  assert.equal(flow.revealRecipientMissing({ isGift: false, mode: 'editor', cardEnabled: true, recipient: { available: true } }).code, 'reveal_recipient_required', 'the legacy personal-card Reveal keeps its rule');
});

test('paid: the buyer keeps the Gift; ONE active invitation linked to it; no Reveal email; the buyer gets the invitation link', async () => {
  seedOrder({ ...SELF_INVITE, reveal_recipient_name: 'Mam', reveal_recipient_email: 'mam@stub.invalid' }); // a stale recipient is never emailed
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} }); // repeated notification
  const [g, ...rest] = issued();
  assert.equal(rest.length, 0);
  assert.equal(g.is_gift, false, 'Self Receive: the purchaser keeps the Gift');
  assert.equal(g.buyer_profile_id, BUYER);
  assert.equal(g.recipient_email ?? null, null);
  assert.equal(g.card_type, 'invitation');
  assert.equal(g.reveal_recipient_email ?? null, null, 'no Reveal recipient on the Gift');
  assert.equal(revealMails().length, 0, 'nobody is emailed: the buyer shares the invitation');
  const invs = db.rows('lg_invitations');
  assert.equal(invs.length, 1);
  assert.deepEqual([invs[0].kind, invs[0].status, invs[0].customer_id, invs[0].gift_instance_id], ['gift', 'active', BUYER, g.id]);
  assert.equal(invs[0].rsvp_enabled, true, 'the optional RSVP chosen in the editor is kept');
  // confirmation page (the buyer's own): the invitation link to share
  const status = await call(lgCheckoutStatus, { payment_id: IDS.payment });
  assert.equal(status.body.status, 'paid');
  assert.equal(status.body.invitation_token, invs[0].token);
  assert.equal(status.body.invitation_title, 'Samen tafelen');
  // the invitee: the invitation + a code-free Gift, never the balance, QR, code or the Gift's own link
  const pub = await I.getPublicInvite(invs[0].token, NOW);
  assert.equal(pub.kind, 'gift');
  assert.equal(pub.rsvp.enabled, true);
  const json = JSON.stringify(pub);
  for (const secret of [g.secure_token, g.gift_code, g.gift_id_public, g.redemption_token, 'buyer@stub.invalid', BUYER]) assert.ok(!json.includes(secret), `public invitation must not contain ${secret}`);
  for (const key of ['balance_cents', 'secure_token', 'gift_code', 'redemption_token', 'qr', 'claim', 'redeem']) assert.ok(!json.includes(`"${key}`), `no ${key}`);
});

test('failed / cancelled payment: no Gift and no invitation; the saved draft stays on the checkout for a retry', async () => {
  for (const status of ['failed', 'canceled', 'expired']) {
    db.reset(); emails.length = 0; seedBusiness();
    seedOrder(SELF_INVITE);
    await handleLgGiftWebhook({ paymentRowId: IDS.payment, status, metadata: {} });
    assert.equal(issued().length, 0, `${status}: no Gift issued`);
    assert.equal(db.rows('lg_invitations').length, 0, `${status}: no invitation`);
    const intent = db.rows('lg_checkout_intents')[0];
    assert.equal(intent.card_type, 'invitation', `${status}: the card type stays`);
    assert.equal(intent.invitation_draft?.title, 'Samen tafelen', `${status}: the draft stays for the retry`);
    const st = await call(lgCheckoutStatus, { payment_id: IDS.payment });
    assert.equal(st.body.invitation_token ?? null, null, `${status}: no invitation link`);
  }
});

test('mode switch: a Self Receive draft left on an order paid as Send as a Gift creates no invitation, and the reverse', async () => {
  seedOrder({ ...SELF_INVITE, is_gift: true, recipient_name: 'Sanne', recipient_email: 'sanne@stub.invalid' });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  let [g] = issued();
  assert.equal(g.is_gift, true);
  assert.equal(db.rows('lg_invitations').length, 0, 'the Self Receive draft never becomes the invitation of a Send-as-a-Gift order');
  assert.equal(g.card_type ?? null, null);

  db.reset(); emails.length = 0; seedBusiness();
  seedOrder({ ...SELF_INVITE, invitation_draft: { ...DRAFT, scope: 'gift' } });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  [g] = issued();
  assert.equal(g.is_gift, false);
  assert.equal(db.rows('lg_invitations').length, 0, 'a Send-as-a-Gift draft never becomes a Self Receive invitation');

  db.reset(); emails.length = 0; seedBusiness();
  seedOrder({ ...SELF_INVITE, is_gift: true, recipient_name: 'Sanne', recipient_email: 'sanne@stub.invalid', invitation_draft: { ...DRAFT, scope: 'gift' } });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(db.rows('lg_invitations').length, 1, 'Send as a Gift with its own invitation is unchanged');
  const st = await call(lgCheckoutStatus, { payment_id: IDS.payment });
  assert.equal(st.body.invitation_token, null, 'the sender never gets the recipient-side invitation link through the confirmation page');
});
