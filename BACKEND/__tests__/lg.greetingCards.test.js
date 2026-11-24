/**
 * A1, 15 greeting cards: what a buyer can save, what is frozen on the Gift, and that a sold card keeps its theme, art and text after the templates change.
 * Run: node --test --experimental-test-module-mocks __tests__/lg.greetingCards.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const { normalizeCardText, resolveCardSnapshot, getFrozenCardLook, listCardTemplates, listCardMoments, adminSetCardMomentTop3, cardMessageLines } = await import('../services/lg.cardTemplates.service.js');
const { updateCheckoutIntent } = await import('../controllers/lg.checkout.controller.js');
const { getRevealTeaser, getReveal } = await import('../controllers/lg.public.controller.js');
const { handleLgGiftWebhook } = await import('../controllers/lg.webhook.controller.js');
const { resolveCheckoutFees } = await import('../services/lg.checkout.service.js');
const { buildVoucherPayload, getVoucherSource } = await import('../services/lg.voucher.service.js');
const { LG_GIFT_SERVICE_FEE_CENTS } = await import('../constants/localgifts.js');

const NOIR = 'tpl-card01';
const res = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const template = (over = {}) => ({ id: NOIR, code: 'CARD01', theme: 'a1_noir', label_nl: 'Noir', label_en: 'Noir', title_nl: 'Voor jou. Met klasse.', title_en: 'For you. With style.', subtitle_nl: 'Een bijzonder gebaar.', subtitle_en: 'A thoughtful gesture.', message_nl: 'nl', message_en: 'en', display_order: 1, active: true, content_version: 2, art_version: 'a1-v1', subtitle_allowed: true, ...over });
const seedCards = () => {
  db.seed('gift_card_templates', [template(), template({ id: 'tpl-98', code: 'CARD98', active: false, art_version: null })]);
  db.seed('gift_card_template_versions', [
    { template_id: NOIR, content_version: 1, snapshot: { theme: 'birthday', title_nl: 'Gefeliciteerd!' } },
    { template_id: NOIR, content_version: 2, snapshot: { theme: 'a1_noir', art_version: 'a1-v1', title_nl: 'Voor jou. Met klasse.' } },
  ]);
};
const patch = async (body) => {
  const r = res();
  await updateCheckoutIntent({ params: { intent_id: IDS.intent }, body: { gift_id: IDS.gift, is_gift: true, locale: 'nl', recipient_name: 'Sophie', delivery_mode: 'share', ...body } }, r);
  return r;
};
const intent = () => db.rows('lg_checkout_intents').find((i) => i.id === IDS.intent);

beforeEach(() => { db.reset(); emails.length = 0; seedBusiness(); seedCards(); });

test('normalizeCardText: newlines, controls, single line', () => {
  assert.equal(normalizeCardText('a\r\nb\rc', { multiline: true }), 'a\nb\nc');
  assert.equal(normalizeCardText('a\n\n\n\nb', { multiline: true }), 'a\n\nb');
  assert.equal(normalizeCardText('a\nb'), 'a b');
  assert.equal(normalizeCardText('a\u0000\u0007b\tc '), 'ab c');
  assert.equal(normalizeCardText('👩‍🎓 ok'), '👩‍🎓 ok', 'emoji joiners stay');
  assert.equal(normalizeCardText('<script>x</script>'), '<script>x</script>', 'kept as typed, escaped on output');
  assert.equal(normalizeCardText(null), '');
});

test('snapshot: buyer text is frozen with the current version; defaults per language', async () => {
  const s = await resolveCardSnapshot({ templateId: NOIR, title: ' Mijn titel ', subtitle: 'Mijn sub', locale: 'nl' });
  assert.deepEqual(s, { card_template_id: NOIR, card_title: 'Mijn titel', card_subtitle: 'Mijn sub', card_content_version: 2 });
  const d = await resolveCardSnapshot({ templateId: NOIR, locale: 'en' });
  assert.equal(d.card_title, 'For you. With style.');
  assert.equal(d.card_subtitle, 'A thoughtful gesture.');
});

test('snapshot: the buyer can remove the subtitle; a card without subtitle never gets one', async () => {
  assert.equal((await resolveCardSnapshot({ templateId: NOIR, subtitle: '  ' })).card_subtitle, null);
  db.rows('gift_card_templates')[0].subtitle_allowed = false;
  assert.equal((await resolveCardSnapshot({ templateId: NOIR, subtitle: 'Toch' })).card_subtitle, null);
  assert.equal((await resolveCardSnapshot({ templateId: NOIR })).card_subtitle, null);
});

test('snapshot: inactive or unknown template refused', async () => {
  assert.equal(await resolveCardSnapshot({ templateId: 'tpl-98' }), null);
  assert.equal(await resolveCardSnapshot({ templateId: 'nope' }), null);
});

test('public list: the inactive CARD98 is hidden; art and subtitle rule are served', async () => {
  const list = await listCardTemplates();
  assert.deepEqual(list.map((t) => t.code), ['CARD01']);
  assert.equal(list[0].art_version, 'a1-v1');
  assert.equal(list[0].subtitle_allowed, true);
});

test('frozen look: from the Gift\'s own version, never the live template', async () => {
  assert.deepEqual(await getFrozenCardLook({ templateId: NOIR, contentVersion: 1 }), { theme: 'birthday', art_version: null });
  assert.deepEqual(await getFrozenCardLook({ templateId: NOIR, contentVersion: 2 }), { theme: 'a1_noir', art_version: 'a1-v1' });
  assert.deepEqual(await getFrozenCardLook({ templateId: NOIR, contentVersion: 77 }), { theme: 'neutral', art_version: null }, 'no snapshot: neutral, not a card never bought');
});

test('reveal of a sold Gift after the upgrade: old theme, old text, no new art, in teaser and full reveal', async () => {
  const g = seedInstance({ card_template_id: NOIR, card_content_version: 1, card_title: 'Gefeliciteerd!', card_subtitle: 'Op een dag vol plezier', personal_message: 'Oude tekst', is_gift: true, recipient_name: 'S', card_template: { code: 'CARD01', theme: 'a1_noir' } });
  for (const handler of [getRevealTeaser, getReveal]) {
    const r = res();
    await handler({ params: { secure_token: g.secure_token }, headers: {}, get: () => undefined }, r);
    assert.equal(r.statusCode, 200);
    assert.deepEqual(r.body.card, { template_code: 'CARD01', theme: 'birthday', art_version: null, title: 'Gefeliciteerd!', subtitle: 'Op een dag vol plezier', content_version: 1 });
    assert.equal(r.body.personal_message, 'Oude tekst');
  }
});

test('reveal of a new card: its art version; template edit afterwards changes nothing', async () => {
  const g = seedInstance({ card_template_id: NOIR, card_content_version: 2, card_title: 'Eigen titel', card_subtitle: null, is_gift: true, card_template: { code: 'CARD01', theme: 'a1_noir' } });
  const t = db.rows('gift_card_templates')[0]; t.theme = 'a1_changed'; t.art_version = 'a1-v2'; t.content_version = 3;
  const r = res();
  await getRevealTeaser({ params: { secure_token: g.secure_token }, headers: {} }, r);
  assert.equal(r.body.card.art_version, 'a1-v1');
  assert.equal(r.body.card.theme, 'a1_noir');
  assert.equal(r.body.card.title, 'Eigen titel');
  assert.equal(r.body.card.subtitle, null);
});

test('teaser before opening: card, but no Gift, merchant, value, code or QR', async () => {
  const g = seedInstance({ card_template_id: NOIR, card_content_version: 2, card_title: 'T', is_gift: true });
  const r = res();
  await getRevealTeaser({ params: { secure_token: g.secure_token }, headers: {} }, r);
  for (const key of ['gift', 'location', 'value_cents', 'balance_cents', 'gift_code', 'voucher', 'qr_code_base64', 'gift_id_public', 'expires_at']) assert.equal(r.body[key], undefined, key);
});

test('opening the teaser changes nothing about the Gift', async () => {
  const g = seedInstance({ card_template_id: NOIR, card_content_version: 2, card_title: 'T', is_gift: true });
  const before = JSON.stringify(db.rows('gift_instances'));
  await getRevealTeaser({ params: { secure_token: g.secure_token }, headers: {} }, res());
  assert.equal(JSON.stringify(db.rows('gift_instances')), before);
  assert.equal(db.rows('gift_redemptions').length, 0);
});

test('opening the card (full reveal) redeems nothing: status, balance and ledger unchanged, no account needed', async () => {
  const g = seedInstance({ card_template_id: NOIR, card_content_version: 2, card_title: 'T', is_gift: true, balance_cents: 2500, value_cents: 2500, voucher_theme: 'blue' });
  const r = res();
  await getReveal({ params: { secure_token: g.secure_token }, headers: {}, get: () => undefined }, r);
  assert.equal(r.statusCode, 200);
  const after = db.rows('gift_instances').find((i) => i.id === g.id);
  assert.equal(after.status, 'delivered');
  assert.equal(after.balance_cents, 2500);
  assert.equal(db.rows('gift_redemptions').length, 0);
});

test('the card never reaches the voucher: same theme, value and credentials whichever card was bought', async () => {
  const a = seedInstance({ value_cents: 2500, balance_cents: 1000, status: 'partially_redeemed', voucher_theme: 'blue', card_template_id: NOIR, card_content_version: 2 });
  const b = seedInstance({ value_cents: 2500, balance_cents: 1000, status: 'partially_redeemed', voucher_theme: 'blue', card_template_id: null });
  const view = async (g) => buildVoucherPayload(await getVoucherSource(g.id), { viewerIsHolder: true, qrDataUrl: 'q' });
  const [va, vb] = [await view(a), await view(b)];
  for (const k of ['theme', 'original_cents', 'remaining_cents', 'status']) assert.equal(va[k], vb[k], k);
  assert.equal(va.theme, 'blue', 'a partly used €25 stays blue');
});

test('changing the card on an order changes neither the amount nor the fee', async () => {
  const one = '11111111-1111-4111-8111-111111111111'; const two = '22222222-2222-4222-8222-222222222222';
  db.rows('gift_card_templates')[0].id = one;
  db.seed('gift_card_templates', [template({ id: two, code: 'CARD02' })]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'open', locale: 'nl' }]);
  await patch({ card_template_id: one });
  const first = { ...intent() };
  await patch({ card_template_id: two });
  assert.equal(intent().card_template_id, two);
  assert.equal(intent().amount_cents, first.amount_cents);
  assert.equal(intent().service_fee_cents, first.service_fee_cents);
  assert.equal(first.service_fee_cents, 199);
});

test('a refunded Gift shows no card or message on the teaser', async () => {
  const g = seedInstance({ status: 'refunded', card_template_id: NOIR, card_content_version: 2, card_title: 'T', personal_message: 'x', is_gift: true });
  const r = res();
  await getRevealTeaser({ params: { secure_token: g.secure_token }, headers: {} }, r);
  assert.equal(r.body.card, undefined);
  assert.equal(r.body.personal_message, undefined);
});

test('PATCH: saves front text, subtitle, message and the version; normalizes', async () => {
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'open', locale: 'nl' }]);
  const r = await patch({ card_template_id: '11111111-1111-4111-8111-111111111111', card_title: 'x' });
  assert.equal(r.statusCode, 400, 'unknown template refused');
  db.rows('gift_card_templates')[0].id = '11111111-1111-4111-8111-111111111111';
  const ok = await patch({ card_template_id: '11111111-1111-4111-8111-111111111111', card_title: 'Titel', card_subtitle: 'Sub', personal_message: 'Regel 1\r\nRegel 2', sender_name: ' Emma ' });
  assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
  const i = intent();
  assert.equal(i.card_title, 'Titel');
  assert.equal(i.card_subtitle, 'Sub');
  assert.equal(i.card_content_version, 2);
  assert.equal(i.personal_message, 'Regel 1\nRegel 2');
  assert.equal(i.sender_name, 'Emma');
});

test('PATCH: limits on subtitle, title and message lines', async () => {
  db.rows('gift_card_templates')[0].id = '11111111-1111-4111-8111-111111111111';
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'open', locale: 'nl' }]);
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal((await patch({ card_template_id: id, card_subtitle: 'x'.repeat(61) })).statusCode, 400);
  assert.equal((await patch({ card_template_id: id, card_title: 'x'.repeat(61) })).statusCode, 400);
  assert.equal((await patch({ card_template_id: id, personal_message: 'x'.repeat(501) })).statusCode, 400);
  assert.equal((await patch({ card_template_id: id, personal_message: Array(18).fill('a').join('\n') })).statusCode, 400);
  assert.equal((await patch({ card_template_id: id, personal_message: 'x'.repeat(500) })).statusCode, 200, 'a full 500-character message fits');
  assert.equal(cardMessageLines('x'.repeat(500)), 13);
});

test('PATCH after purchase is refused and changes nothing', async () => {
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'paid', locale: 'nl', card_title: 'Gekocht' }]);
  const r = await patch({ personal_message: 'Anders' });
  assert.notEqual(r.statusCode, 200);
  assert.equal(intent().card_title, 'Gekocht');
  assert.equal(intent().personal_message, undefined);
});

test('payment: the Gift gets the card exactly as saved on the order, once', async () => {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'b@stub.invalid', customer_name: 'B', locale: 'en', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_a', amount_cents: 5000, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', is_gift: true, recipient_name: 'S', recipient_email: 's@stub.invalid', card_template_id: NOIR, card_title: 'Titel', card_subtitle: 'Sub', card_content_version: 2, sender_name: 'Emma', personal_message: 'Tekst', locale: 'en' }]);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'paid', metadata: {} });
  const list = db.rows('gift_instances').filter((i) => i.payment_id === IDS.payment);
  assert.equal(list.length, 1);
  const g = list[0];
  assert.deepEqual([g.card_template_id, g.card_title, g.card_subtitle, g.card_content_version, g.sender_name, g.personal_message], [NOIR, 'Titel', 'Sub', 2, 'Emma', 'Tekst']);
});

test('a failed payment issues no Gift for a card order', async () => {
  db.seed('payments', [{ id: IDS.payment, product: 'lg_gift', status: 'pending', customer_email: 'b@stub.invalid', customer_name: 'B', locale: 'nl', checkout_intent_id: IDS.intent, mollie_payment_id: 'tr_a', amount_cents: 5000, gift_instance_id: null }]);
  db.seed('lg_checkout_intents', [{ id: IDS.intent, gift_template_id: IDS.gift, status: 'pending_payment', is_gift: true, card_template_id: NOIR, card_title: 'T', card_content_version: 2 }]);
  await handleLgGiftWebhook({ paymentRowId: IDS.payment, status: 'failed', metadata: {} });
  assert.equal(db.rows('gift_instances').length, 0);
});

test('fee (23 Nov 2026 brief): €1.99 Gift Service on every purchase, a self-purchase included', () => {
  assert.equal(LG_GIFT_SERVICE_FEE_CENTS, 199);
  assert.equal(resolveCheckoutFees({ isGift: true, videoMessageUrl: null }).serviceFeeCents, 199);
  assert.equal(resolveCheckoutFees({ isGift: false, videoMessageUrl: null }).serviceFeeCents, 199);
});

test('code deployed before migration 207: no moments, no error', async () => {
  db.failNext.gift_card_moments = { select: { message: "Could not find the table 'public.gift_card_moments' in the schema cache" } };
  assert.deepEqual(await listCardMoments(), []);
});

test('card moments: ordered top three, inactive cards dropped; Admin needs three different active cards', async () => {
  db.seed('gift_card_templates', [template({ id: 'b', code: 'CARD02' }), template({ id: 'c', code: 'CARD03' })]);
  db.seed('gift_card_moments', [{ id: 'm1', key: 'celebrate', label_nl: 'Iets te vieren', label_en: 'Something to celebrate', active: true }]);
  db.seed('gift_card_moment_cards', [{ moment_id: 'm1', rank: 1, template_id: 'c' }, { moment_id: 'm1', rank: 2, template_id: 'b' }, { moment_id: 'm1', rank: 3, template_id: 'tpl-98' }]);
  assert.deepEqual((await listCardMoments())[0].card_codes, ['CARD03', 'CARD02']);
  await assert.rejects(adminSetCardMomentTop3('m1', ['CARD01', 'CARD01', 'CARD02'], 'a'), /three different/);
  await assert.rejects(adminSetCardMomentTop3('m1', ['CARD01', 'CARD02', 'CARD98'], 'a'), /active/);
  const out = await adminSetCardMomentTop3('m1', ['CARD02', 'CARD01', 'CARD03'], 'a');
  assert.deepEqual(out.card_moments[0].card_codes.slice().sort(), ['CARD01', 'CARD02', 'CARD03']);
});
