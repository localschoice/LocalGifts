/**
 * scripts/smoke-test-gift-card.js
 *
 * LocalGifts 1.0 section 6 (Gift Card) - live checks against the real backend + database (migration 193 applied):
 *   - GET /api/lg/card-templates returns the nine templates with NL/EN copy, Moment links and occasion overrides
 *   - a checkout intent stores the chosen template + final title + sender, freezing the subtitle and content version
 *   - a 500-character message is accepted, 501 is refused; an unknown template, an over-long title / sender are refused
 *   - a purchase for yourself has NO card (everything null); a PATCH that does not mention the card keeps it
 *   - after a (Mollie test-mode) payment completed through the real webhook handler, the card is frozen on the gift, and editing or
 *     deactivating the template afterwards does NOT change what the recipient's reveal shows
 *   - changing the card never changes the Gift or the price
 *
 * Writes "[SMOKE TEST]" rows (one throwaway template CARD98 that stays, inactive, because a bought card references it - same convention
 * as the other smoke tests). Usage: node scripts/smoke-test-gift-card.js   (backend on PORT, default 3001)
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-card-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const createIntent = (b) => call('POST', '/api/lg/checkout/intent', b);
const patchIntent = (id, b) => call('PATCH', `/api/lg/checkout/intent/${id}`, b);
const pay = (id) => call('POST', `/api/lg/checkout/intent/${id}/pay`, {}, { 'Idempotency-Key': crypto.randomUUID() });
async function complete(paymentId) {
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
}

console.log('\n-- Templates API --');
const list = await call('GET', '/api/lg/card-templates');
const templates = list.body.templates ?? [];
const real = templates.filter((t) => /^CARD0[1-9]$/.test(t.code));
check('the nine templates CARD01..CARD09 are returned', real.length === 9, `got ${real.map((t) => t.code).join(',')}`);
check('every template has NL + EN title and suggested message', real.every((t) => t.title_nl && t.title_en && t.message_nl && t.message_en));
check('Birthday Moment suggests CARD01; CARD09 has no Moment (direct purchase default)', real.find((t) => t.code === 'CARD01')?.moment_keys.includes('birthday') && real.find((t) => t.code === 'CARD09')?.moment_keys.length === 0);
check('"Get well" is an occasion of CARD06 with its own title ("Get Well Soon")', real.find((t) => t.code === 'CARD06')?.occasions.some((o) => o.occasion_key === 'Get well' && o.title_en === 'Get Well Soon'));
check('default template is CARD09', list.body.default_template_code === 'CARD09');
check('versions start at 1', real.every((t) => t.content_version >= 1));

// Fixtures: a throwaway business + gift, and a throwaway template.
const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Gift card ${RUN}`, slug: `smoke-test-gift-card-${RUN}`, category: 'Bar & Café',
  description_nl: 'Test', description_en: 'Test', address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink',
  price_cents: 6900, offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published',
}).select().single();
let { data: tpl } = await supabaseAdmin.from('gift_card_templates').insert({
  code: 'CARD98', theme: 'neutral', label_nl: '[SMOKE TEST] kaart', label_en: '[SMOKE TEST] card',
  title_nl: 'Testtitel', title_en: 'Test title', subtitle_nl: 'Testondertitel', subtitle_en: 'Test subtitle', message_nl: 'Testbericht', message_en: 'Test message', display_order: 98,
}).select().single();
if (!tpl) ({ data: tpl } = await supabaseAdmin.from('gift_card_templates').select('*').eq('code', 'CARD98').single()); // a previous run left it
await supabaseAdmin.from('gift_card_templates').update({ active: true, title_en: 'Test title', subtitle_en: 'Test subtitle', message_en: 'Test message' }).eq('id', tpl.id);
const { data: tplNow } = await supabaseAdmin.from('gift_card_templates').select('*').eq('id', tpl.id).single();

const base = { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER, delivery_mode: 'share', locale: 'en' };

console.log('\n-- Intent stores + freezes the card --');
let r = await createIntent({ ...base, card_template_id: tplNow.id, card_title: '  Happy Test Day  ', sender_name: ' Alex ', personal_message: 'x'.repeat(500) });
check('intent created with card + 500-character message (201)', r.status === 201, JSON.stringify(r.body));
const intentId = r.body.intent_id;
check('template id, trimmed title, frozen subtitle + content version, sender are returned', r.body.card_template_id === tplNow.id && r.body.card_title === 'Happy Test Day' && r.body.card_subtitle === 'Test subtitle' && r.body.card_content_version === tplNow.content_version && r.body.sender_name === 'Alex', JSON.stringify(r.body));
check('the card adds no cost: gift 69.00 + 1.99 service fee = 70.99', r.body.amount_cents === 7099 && r.body.service_fee_cents === 199, JSON.stringify(r.body));

r = await createIntent({ ...base, personal_message: 'x'.repeat(501) });
check('a 501-character message is refused (400)', r.status === 400, JSON.stringify(r.body));
r = await createIntent({ ...base, card_template_id: crypto.randomUUID() });
check('an unknown template is refused (400, card_template_unavailable)', r.status === 400 && r.body.code === 'card_template_unavailable', JSON.stringify(r.body));
r = await createIntent({ ...base, card_template_id: tplNow.id, card_title: 'y'.repeat(61) });
check('a title over 60 characters is refused (400)', r.status === 400, JSON.stringify(r.body));
r = await createIntent({ ...base, card_template_id: tplNow.id, sender_name: 'z'.repeat(51) });
check('a sender name over 50 characters is refused (400)', r.status === 400, JSON.stringify(r.body));
r = await createIntent({ ...base, card_template_id: 'not-a-uuid' });
check('a malformed template id is refused (400)', r.status === 400, JSON.stringify(r.body));

console.log('\n-- Editing --');
r = await patchIntent(intentId, { ...base, personal_message: 'Edited message' });
check('a PATCH that does not mention the card keeps it', r.status === 200 && r.body.card_template_id === tplNow.id && r.body.card_title === 'Happy Test Day' && r.body.sender_name === 'Alex', JSON.stringify(r.body));
const cardCodes = real.find((t) => t.code === 'CARD05');
r = await patchIntent(intentId, { ...base, card_template_id: cardCodes.id, card_title: 'Dankjewel!' });
check('switching the card style changes only the card, never the gift or price', r.status === 200 && r.body.card_template_id === cardCodes.id && r.body.card_title === 'Dankjewel!' && r.body.gift_id === gift.id && r.body.amount_cents === 7099, JSON.stringify(r.body));
r = await patchIntent(intentId, { ...base, card_template_id: tplNow.id, card_title: 'Happy Test Day', sender_name: 'Alex', personal_message: 'Edited message' });
check('switched back to the test template', r.status === 200 && r.body.card_template_id === tplNow.id, JSON.stringify(r.body));
r = await patchIntent(intentId, { ...base, is_gift: false });
check('a purchase for yourself has NO card (all null)', r.status === 200 && r.body.card_template_id === null && r.body.card_title === null && r.body.sender_name === null, JSON.stringify(r.body));
r = await patchIntent(intentId, { ...base, card_template_id: tplNow.id, card_title: 'Happy Test Day', sender_name: 'Alex', personal_message: 'Edited message' });
check('back to a gift for someone: card set again', r.status === 200 && r.body.card_title === 'Happy Test Day', JSON.stringify(r.body));

console.log('\n-- Paid: the card is frozen on the gift and on the reveal --');
const paid1 = await pay(intentId);
check('payment created for the share purchase', paid1.status === 200 && !!paid1.body.payment_id, JSON.stringify(paid1.body));
await complete(paid1.body.payment_id);
const { data: instance } = await supabaseAdmin.from('gift_instances').select('*').eq('payment_id', paid1.body.payment_id).single();
check('gift instance carries template, final title, subtitle, content version and sender', instance?.card_template_id === tplNow.id && instance.card_title === 'Happy Test Day' && instance.card_subtitle === 'Test subtitle' && instance.card_content_version === tplNow.content_version && instance.sender_name === 'Alex', JSON.stringify(instance));
check('the personal message was stored with the order', instance?.personal_message === 'Edited message');

const revealBefore = (await call('GET', `/api/lg/reveal/${instance.secure_token}`)).body;
const teaserBefore = (await call('GET', `/api/lg/reveal/${instance.secure_token}/teaser`)).body;
check('reveal returns the card (title, subtitle, theme) and the sender name', revealBefore.card?.title === 'Happy Test Day' && revealBefore.card?.subtitle === 'Test subtitle' && revealBefore.card?.theme === 'neutral' && revealBefore.sender_name === 'Alex', JSON.stringify(revealBefore.card));
check('the pre-unwrap teaser also returns the card (cosmetic) but not the gift', teaserBefore.card?.title === 'Happy Test Day' && !teaserBefore.gift && !teaserBefore.qr_code_base64, JSON.stringify(teaserBefore));

console.log('\n-- Editing the template afterwards does NOT change the bought card --');
await supabaseAdmin.from('gift_card_templates').update({ title_en: 'CHANGED TITLE', subtitle_en: 'CHANGED SUB', message_en: 'CHANGED MESSAGE', active: false }).eq('id', tplNow.id);
const { data: afterEdit } = await supabaseAdmin.from('gift_card_templates').select('content_version').eq('id', tplNow.id).single();
check('editing the template bumped its content version', afterEdit.content_version > tplNow.content_version, `${tplNow.content_version} -> ${afterEdit.content_version}`);
const { data: versions } = await supabaseAdmin.from('gift_card_template_versions').select('content_version').eq('template_id', tplNow.id);
check('every content version was recorded', versions.length >= afterEdit.content_version, JSON.stringify(versions));
const revealAfter = (await call('GET', `/api/lg/reveal/${instance.secure_token}`)).body;
check('the reveal still shows the ORIGINAL title, subtitle and message', revealAfter.card?.title === 'Happy Test Day' && revealAfter.card?.subtitle === 'Test subtitle' && revealAfter.personal_message === 'Edited message', JSON.stringify(revealAfter.card));
r = await createIntent({ ...base, card_template_id: tplNow.id });
check('a deactivated template can no longer be bought (400)', r.status === 400 && r.body.code === 'card_template_unavailable', JSON.stringify(r.body));
check('the card endpoint no longer offers the deactivated template', !((await call('GET', '/api/lg/card-templates')).body.templates ?? []).some((t) => t.id === tplNow.id));

console.log('\n-- Gifts bought without a card (older / self purchases) still reveal --');
r = await createIntent({ gift_id: gift.id, is_gift: false, buyer_email: BUYER });
const selfPay = await pay(r.body.intent_id);
await complete(selfPay.body.payment_id);
const { data: selfInstance } = await supabaseAdmin.from('gift_instances').select('secure_token, card_template_id, sender_name').eq('payment_id', selfPay.body.payment_id).single();
check('a self purchase has no card on the gift', selfInstance.card_template_id === null && selfInstance.sender_name === null);
const selfReveal = await call('GET', `/api/lg/reveal/${selfInstance.secure_token}`);
check('its reveal works and card is null', selfReveal.status === 200 && selfReveal.body.card === null, JSON.stringify(selfReveal.body).slice(0, 200));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
