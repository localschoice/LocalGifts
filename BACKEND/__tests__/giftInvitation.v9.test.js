/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026; migration 265). The real webhook handler issues the Gift; the card
 * type never changes ownership or redemption; an Invitation is created once from the checkout draft; the public invitation link shows a
 * code-free Gift only; RSVP Yes -> No and cancelling the invitation leave the Gift untouched; no Wishlist on a Gift-linked invitation.
 * Run: node --test --experimental-test-module-mocks __tests__/giftInvitation.v9.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { getRevealShare, getRevealTeaser } = await import('../controllers/lg.public.controller.js');
const GI = await import('../services/lg.giftInvitation.service.js');
const I = await import('../services/lg.invites.service.js');
const invitesController = await import('../controllers/lg.invites.controller.js');

const BUYER = 'cust-buyer';
const NOW = new Date('2026-12-03T10:00:00Z');
const call = async (handler, params, { body = {}, customer = null } = {}) => {
  const res = { code: 200, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set(k, v) { this.headers[k] = v; return this; } };
  await handler({ params, query: {}, body, headers: {}, customer, get: () => null }, res);
  return res;
};
const DRAFT = {
  format_key: 'samen_tafelen', locale: 'nl', title: 'Samen tafelen',
  front: { mode: 'color', bg_color: '#F3E7D7', photo_url: null, lines: [{ id: 'l1', text: 'Samen', font: 'script', size: 40, color: '#3A1F1D' }, { id: 'l2', text: 'tafelen', font: 'serif', size: 52, color: '#3A1F1D' }] },
  message: 'Ik neem je mee uit eten', sender_name: 'Clement', event_date: '', start_time: '', end_time: '',
  address: 'Kerkstraat 1, Zandvoort', lat: null, lng: null, place_name: 'Bistro Noor', location_note: '', emoji: null,
  rsvp_enabled: false, rsvp_deadline: '', rsvp_allow_guests: false, wishlist_on: true, wishlist_consent: true,
};
const CARD = { set_id: null, locale: 'nl', front: { kicker: 'VOOR JOU', headline: ['Er wacht iets', 'leuks op je'], accent: '', closing: 'Van Clement' }, back_suggestion: null, back_variant: null, card_label: null, front_edited: false, giver_joins: false };

function seedOrder(intent) {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'buyer@stub.invalid', customer_name: 'Clement', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_live', amount_cents: 2699, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', locale: 'nl', card_style: 'classic', buyer_email: 'buyer@stub.invalid', service_fee_cents: 199, video_fee_cents: 0, amount_cents: 2699, ...intent }]);
}
const ROUTES = {
  send: { is_gift: true, recipient_name: 'Sanne', recipient_email: 'sanne@stub.invalid', delivery_mode: 'now' },
  self: { is_gift: false, reveal_recipient_name: 'Sanne', reveal_recipient_email: 'sanne@stub.invalid' },
};
const TYPES = {
  card: { card_type: 'card', personalisation_mode: 'editor', card_enabled: true, card_copy: CARD, personal_message: 'Fijne dag!', invitation_draft: null },
  invitation: { card_type: 'invitation', personalisation_mode: 'editor', card_enabled: true, card_copy: null, personal_message: null, invitation_draft: DRAFT },
};
const OWNERSHIP = ['is_gift', 'buyer_email', 'buyer_profile_id', 'recipient_email', 'recipient_name', 'status', 'type', 'value_cents', 'balance_cents', 'price_paid_cents', 'expires_at', 'delivery_mode', 'refund_lock'];
const ownership = (g) => Object.fromEntries(OWNERSHIP.map((k) => [k, k === 'expires_at' ? (g[k] ? 'set' : null) : g[k] ?? null]));
const issue = async (route, type) => {
  db.reset(); emails.length = 0; seedBusiness();
  db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid', name: 'Clement' }]);
  seedOrder({ ...ROUTES[route], ...TYPES[type] });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  return db.rows('gift_instances').find((i) => i.payment_id === IDS.payment);
};
const SECRETS = (g) => [g.secure_token, g.gift_code, g.gift_id_public, g.redemption_token, 'buyer@stub.invalid', 'sanne@stub.invalid', BUYER].filter(Boolean);

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); });

test('ownership: both routes x both card types issue identical ownership and redemption fields; only the card type differs', async () => {
  for (const route of ['send', 'self']) {
    const card = await issue(route, 'card');
    const cardOwnership = ownership(card);
    const inv = await issue(route, 'invitation');
    assert.deepEqual(ownership(inv), cardOwnership, `${route}: the card type never changes ownership or redemption`);
    assert.equal(inv.card_type, 'invitation');
    assert.equal(inv.is_gift, route === 'send', 'Send as a Gift: the recipient owns it; Self Receive: the purchaser keeps it');
    assert.equal(inv.buyer_profile_id, BUYER);
    assert.equal(inv.personal_message ?? null, null, 'only the selected type goes into the Gift: no personal-card message with an Invitation');
  }
});

test('webhook creates the Gift-linked invitation once (repeated notification), from the draft, owned by the buyer, without Wishlist', async () => {
  const g = await issue('send', 'invitation');
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} }); // repeated notification
  await GI.attachCardTypeToInstance({ id: g.id, buyer_profile_id: BUYER }, db.rows('lg_checkout_intents')[0], { mode: 'editor', cardEnabled: true }); // a retry
  const invs = db.rows('lg_invitations');
  assert.equal(invs.length, 1, 'exactly one invitation');
  const inv = invs[0];
  assert.equal(inv.kind, 'gift');
  assert.equal(inv.gift_instance_id, g.id);
  assert.equal(inv.checkout_intent_id, IDS.intent);
  assert.equal(inv.customer_id, BUYER);
  assert.equal(inv.title, 'Samen tafelen');
  assert.equal(inv.message, 'Ik neem je mee uit eten');
  assert.equal(inv.place_name, 'Bistro Noor');
  assert.equal(inv.rsvp_enabled, false, 'RSVP off by default');
  assert.equal(db.rows('lg_invitation_wishlist_links').length, 0, 'the draft wishlist flags are ignored');
  const pub = await I.getPublicInvite(inv.token, NOW);
  assert.equal(pub.wishlist, null);
  assert.equal(pub.kind, 'gift');
  const own = await I.getMyInvite(BUYER, inv.id, NOW);
  assert.equal(own.wishlist, null);
  const res = await call(invitesController.enableWishlist, { id: inv.id }, { body: { consent: true }, customer: { customerId: BUYER } });
  assert.equal(res.code, 409);
  assert.equal(res.body.error, 'wishlist_not_available');
  assert.equal((await I.listMyInvites(BUYER, NOW)).invites.length, 1, 'managed in My invitations');
});

test('a Personal card or a purchase without Gift Reveal never creates an invitation', async () => {
  await issue('send', 'card');
  assert.equal(db.rows('lg_invitations').length, 0);
  db.reset(); seedBusiness(); db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid' }]);
  seedOrder({ ...ROUTES.self, ...TYPES.invitation, personalisation_mode: 'none', card_enabled: false });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  assert.equal(db.rows('lg_invitations').length, 0, 'skipped personalisation keeps the existing route behaviour');
});

test('public invitation link: code-free Gift presentation only; no QR, code, claim, secure link, owner or emails', async () => {
  for (const route of ['send', 'self']) {
    const g = await issue(route, 'invitation');
    const inv = db.rows('lg_invitations')[0];
    const pub = await I.getPublicInvite(inv.token, NOW);
    assert.equal(pub.gift.available, true);
    assert.equal(pub.gift.business_name, 'Bistro Noor');
    assert.equal(pub.gift.value_cents, 5000);
    const json = JSON.stringify(pub);
    for (const secret of SECRETS(g)) assert.ok(!json.includes(secret), `${route}: public payload must not contain ${secret}`);
    for (const key of ['qr', 'secure_token', 'gift_code', 'redemption_token', 'claim', 'redeem', 'balance_cents', 'gift_instance_id', 'customer_id']) assert.ok(!json.includes(`"${key}`), `${route}: no ${key}`);
  }
});

test('Reveal: the recipient link and the Self Receive share link carry the invitation (no Gift credentials in it); a card Gift has none', async () => {
  const sent = await issue('send', 'invitation');
  const teaser = await call(getRevealTeaser, { secure_token: sent.secure_token });
  assert.equal(teaser.code, 200);
  assert.equal(teaser.body.invitation.title, 'Samen tafelen');
  assert.equal(teaser.body.invitation.gift, null, 'the recipient sees their own real Gift after the invitation, not a copy');
  const invJson = JSON.stringify(teaser.body.invitation);
  for (const secret of SECRETS(sent)) assert.ok(!invJson.includes(secret), `invitation part must not contain ${secret}`);

  const self = await issue('self', 'invitation');
  assert.ok(self.reveal_share_token, 'Self Receive with an Invitation still gets the Reveal-only link (migration 254 email flow)');
  const share = await call(getRevealShare, { share_token: self.reveal_share_token });
  assert.equal(share.code, 200);
  assert.equal(share.body.invitation.title, 'Samen tafelen');
  const shareJson = JSON.stringify(share.body);
  for (const secret of [self.secure_token, self.gift_code, self.gift_id_public, self.redemption_token]) assert.ok(!shareJson.includes(secret));

  const card = await issue('send', 'card');
  assert.equal((await call(getRevealTeaser, { secure_token: card.secure_token })).body.invitation, null, 'the Personal card Reveal is unchanged');
});

test('RSVP Yes -> No and cancelling the invitation leave ownership and redemption identical; a cancelled invitation falls back to the neutral Reveal', async () => {
  const g = await issue('send', 'invitation');
  const inv = db.rows('lg_invitations')[0];
  await I.updateInvite(BUYER, inv.id, { rsvp_enabled: true });
  const before = JSON.stringify(db.rows('gift_instances'));
  const r = await I.submitResponse(inv.token, { name: 'Sanne', status: 'yes' }, NOW);
  await I.updateOwnResponse(inv.token, r.edit_token, { status: 'no' }, NOW);
  assert.equal(JSON.stringify(db.rows('gift_instances')), before, 'RSVP never touches the Gift');
  await I.updateInvite(BUYER, inv.id, { title: 'Nieuw etentje' });
  assert.equal(JSON.stringify(db.rows('gift_instances')), before, 'editing the invitation never changes the transaction');
  await I.cancelInvite(BUYER, inv.id);
  assert.equal(JSON.stringify(db.rows('gift_instances')), before, 'cancelling the invitation never cancels the Gift');
  assert.equal(db.rows('payments')[0].status, 'paid');
  const teaser = await call(getRevealTeaser, { secure_token: g.secure_token });
  assert.equal(teaser.body.invitation, null);
  assert.equal(teaser.body.status, 'delivered');
});

test('refunded Gift: the invitation shows no Gift presentation', async () => {
  const g = await issue('self', 'invitation');
  db.rows('gift_instances').find((x) => x.id === g.id).status = 'refunded';
  const pub = await I.getPublicInvite(db.rows('lg_invitations')[0].token, NOW);
  assert.deepEqual(pub.gift, { available: false });
});

test('checkout: card type validation, an Invitation clears the personal-card message / video, pay check needs a complete draft and an account', async () => {
  assert.match(GI.normalizeCardTypeBody({ card_type: 'poster' }), /card_type/);
  assert.match(GI.normalizeCardTypeBody({ invitation_draft: [] }), /object/);
  assert.match(GI.normalizeCardTypeBody({ invitation_draft: { message: 'x'.repeat(25000) } }), /too large/);
  const body = { card_type: 'invitation', personal_message: 'hoi', video_message_url: 'v.mp4', card_copy: CARD };
  assert.equal(GI.normalizeCardTypeBody(body), null);
  assert.deepEqual([body.personal_message, body.video_message_url, body.card_copy], [null, null, null]);

  db.seed('profiles', [{ id: BUYER, email: 'buyer@stub.invalid' }]);
  db.seed('lg_checkout_intents', [{ id: 'i1', status: 'open', buyer_email: 'buyer@stub.invalid', card_type: 'invitation', invitation_draft: { ...DRAFT, front: { ...DRAFT.front, lines: [{ text: '  ' }] } } }]);
  assert.equal((await GI.invitationMissing({ intent: { id: 'i1', buyer_email: 'buyer@stub.invalid' }, mode: 'editor', cardEnabled: true })).code, 'invitation_incomplete');
  assert.equal(await GI.invitationMissing({ intent: { id: 'i1' }, mode: 'none', cardEnabled: false }), null, 'skipped: nothing to check');
  db.seed('lg_checkout_intents', [{ id: 'i2', status: 'open', buyer_email: 'guest@stub.invalid', card_type: 'invitation', invitation_draft: DRAFT }]);
  assert.equal((await GI.invitationMissing({ intent: { id: 'i2', buyer_email: 'guest@stub.invalid' }, mode: 'editor', cardEnabled: true })).code, 'invitation_account_required');
  assert.equal(await GI.invitationMissing({ intent: { id: 'i2', buyer_email: 'buyer@stub.invalid' }, mode: 'editor', cardEnabled: true }), null);

  await GI.saveIntentCardType('i2', { card_type: 'card' });
  assert.equal(db.rows('lg_checkout_intents').find((x) => x.id === 'i2').card_type, 'card');
  assert.equal(db.rows('lg_checkout_intents').find((x) => x.id === 'i2').invitation_draft.title, 'Samen tafelen', 'switching to the card keeps the invitation draft');
  const f = await GI.cardTypeFields('i2');
  assert.equal(f.card_types_available, true);
});
