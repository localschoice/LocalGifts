/**
 * scripts/smoke-test-wrapped-stories.js
 *
 * #52 Master V2 / client answers (19 Oct 2026) - live checks of the Wrapped story engine against the real backend (http://localhost:PORT)
 * and database. Needs migration 187, the staging TEST stories (scripts/seed-wrapped-test-stories.js) and WRAPPED_ALLOW_TEST_STORIES=true +
 * LG_WRAPPED_ENABLED=true on the running backend. Writes "[SMOKE TEST]" rows (a business, two Gifts); the Wrapped story drafts it creates are
 * insert-only rows. Real Mollie test payments are completed through the webhook handler (never Mollie's UI).
 *
 * Usage: node scripts/smoke-test-wrapped-stories.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-wstory-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-wstory-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const vibes = (wish, locale = 'nl') => call('GET', `/api/lg/wrapped/vibes?wish=${wish}&locale=${locale}`);
const keys = (r) => (r.body.vibes ?? []).map((v) => v.key).sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- fixtures
const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Wrapped stories ${RUN}`, slug: `smoke-test-wrapped-stories-${RUN}`, category: 'Bar & Café', description_nl: 'Test', description_en: 'Test',
  address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const mkGift = async (extra) => (await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink', price_cents: 6900,
  offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published', ...extra,
}).select().single()).data;
const plainGift = await mkGift({});
const togetherGift = await mkGift({ together_eligible: 'yes', together_terms_en: 'Both of you must be present.', together_terms_nl: 'Jullie moeten er allebei bij zijn.' });
const base = (gift) => ({ gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER, delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'wrapped', locale: 'en' });
const newIntent = async (gift) => (await call('POST', '/api/lg/checkout/intent', base(gift))).body.intent_id;
const put = (id, b) => call('PUT', `/api/lg/checkout/intent/${id}/wrapped`, b);

console.log('\n-- Which vibes a buyer is offered (only vibes with an approved, ACTIVE story for the Wish + language) --');
let r = await vibes('gw_birthday');
check('Birthday (NL): funny, cheeky, dry, celebratory, mysterious (test stories)', same(keys(r), ['celebratory', 'cheeky', 'dry', 'funny', 'mysterious']), JSON.stringify(r.body.vibes));
check('Funny has two eligible stories for Birthday', r.body.vibes?.find((v) => v.key === 'funny')?.story_count === 2);
check('only the nine public vibes exist; labels are the Dutch ones', r.body.all_vibes?.length === 9 && r.body.all_vibes.some((v) => v.label_nl === 'Bemoedigend') && !r.body.all_vibes.some((v) => v.key === 'heartfelt'), JSON.stringify(r.body.all_vibes?.map((v) => v.key)));
r = await vibes('gw_birthday', 'en');
check('Birthday (EN) has the same vibes (own English content)', same(keys(r), ['celebratory', 'cheeky', 'dry', 'funny', 'mysterious']));
check('Anniversary: only Mysterious (a story can map to several Wishes)', same(keys(await vibes('gw_anniversary')), ['mysterious']));
check('I love you: romantic + sweet', same(keys(await vibes('gw_i_love_you')), ['romantic', 'sweet']));
check('Get well soon: encouraging + sweet', same(keys(await vibes('gw_get_well')), ['encouraging', 'sweet']));
r = await vibes('gw_thank_you');
check('a Wish with only DRAFT official stories (Thank you for everything) offers NO vibe: nothing draft is ever served', keys(r).length === 0, JSON.stringify(r.body.vibes));
check('an unknown Wish offers nothing', keys(await vibes('gw_does_not_exist')).length === 0);

console.log('\n-- Choosing Wish + vibe: the server picks the story; the four-slide contract --');
const i1 = await newIntent(plainGift);
r = await put(i1, { sender_name: 'Alex', vibe_key: 'funny' });
check('a vibe without a Wish is refused (400 wish_required)', r.status === 400 && r.body.error === 'wish_required', JSON.stringify(r.body));
r = await put(i1, { wish_key: 'gw_birthday' });
check('a Wish without a vibe is refused (400 vibe_required)', r.status === 400 && r.body.error === 'vibe_required', JSON.stringify(r.body));
r = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'heartfelt' });
check('a legacy / non-public vibe cannot be chosen any more (400 unknown_vibe)', r.status === 400 && r.body.error === 'unknown_vibe', JSON.stringify(r.body));
r = await put(i1, { wish_key: 'gw_thank_you', vibe_key: 'dry' });
check('a Wish + vibe without an active story is refused (409 story_unavailable), never an unrelated story', r.status === 409 && r.body.error === 'story_unavailable', JSON.stringify(r.body));
r = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'funny', sender_name: 'Alex' });
const s1 = r.body.story;
check('Birthday + Funny gives a story', r.status === 200 && s1?.story?.story_number >= 900001 && s1.story.vibe_key === 'funny', JSON.stringify(r.body).slice(0, 300));
check('the snapshot carries the exact story text in the buyer language (EN)', /^(Happy birthday! One more year wiser|Warning: this message contains a birthday gift)/.test(s1?.story?.hook ?? ''), s1?.story?.hook);
check('slides are exactly hook, story, twist, reveal (reveal = slide 4)', same(s1?.slides, ['hook', 'story', 'twist', 'reveal']), JSON.stringify(s1?.slides));
check('the sender message is NOT a slide; template version is 3.0.0', s1?.template_version === 'wrapped-3.0.0' && !s1.slides.includes('emotion'));
check('Another Story is offered because two Funny stories exist', r.body.story_meta?.can_pick_another === true && r.body.story_meta?.eligible_count === 2);
const same1 = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'funny' });
check('the same Wish + vibe keeps the same story (never silently swapped)', same1.body.story?.story?.story_number === s1.story.story_number && same1.body.created === false);
const other = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'funny', another_story: true, exclude_story_numbers: [s1.story.story_number] });
check('Another Story gives the OTHER Funny story', other.status === 200 && other.body.story.story.story_number !== s1.story.story_number && other.body.story.story.vibe_key === 'funny', JSON.stringify(other.body.story?.story?.story_number));
const back = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'funny', another_story: true, exclude_story_numbers: [s1.story.story_number, other.body.story.story.story_number] });
check('after both were seen the rotation starts over, never repeating the one on screen', back.status === 200 && back.body.story.story.story_number !== other.body.story.story.story_number);
const cheeky = await put(i1, { wish_key: 'gw_birthday', vibe_key: 'cheeky' });
check('changing the vibe picks a story of the new vibe', cheeky.body.story?.story?.vibe_key === 'cheeky' && cheeky.body.story_meta?.can_pick_another === false, JSON.stringify(cheeky.body.story_meta));
const oneOnly = await put(await newIntent(plainGift), { wish_key: 'gw_birthday', vibe_key: 'dry' });
check('Another Story is NOT offered when only one story exists', oneOnly.body.story_meta?.can_pick_another === false && oneOnly.body.story_meta?.eligible_count === 1);

console.log('\n-- Together: Gift verified + story Together text + sender opt-in, default OFF --');
const i2 = await newIntent(plainGift);
r = await put(i2, { wish_key: 'gw_birthday', vibe_key: 'dry', together: true });
check('Together is refused for a Gift that is not verified (400 together_not_available)', r.status === 400 && r.body.error === 'together_not_available', JSON.stringify(r.body));
const i3 = await newIntent(togetherGift);
r = await put(i3, { wish_key: 'gw_birthday', vibe_key: 'cheeky', together: true, together_terms_accepted: true });
check('business "yes" alone is NOT enough: LocalGifts Admin must verify (still 400)', r.status === 400 && r.body.error === 'together_not_available', JSON.stringify(r.body));
await supabaseAdmin.from('gifts').update({ together_verified_at: new Date().toISOString() }).eq('id', togetherGift.id);
r = await put(i3, { wish_key: 'gw_birthday', vibe_key: 'dry', together: true, together_terms_accepted: true });
check('verified Gift but the story has no Together text: refused (400 together_story_unsupported)', r.status === 400 && r.body.error === 'together_story_unsupported', JSON.stringify(r.body));
r = await put(i3, { wish_key: 'gw_birthday', vibe_key: 'cheeky', together: true });
check('terms must be accepted (400 together_terms_required)', r.status === 400 && r.body.error === 'together_terms_required', JSON.stringify(r.body));
r = await put(i3, { wish_key: 'gw_birthday', vibe_key: 'cheeky' });
check('Together is OFF by default', r.status === 200 && r.body.story.together.enabled === false && same(r.body.story.slides, ['hook', 'story', 'twist', 'reveal']));
r = await put(i3, { wish_key: 'gw_birthday', vibe_key: 'cheeky', together: true, together_terms_accepted: true });
check('all three conditions + opt-in: Together slide comes after the reveal', r.status === 200 && same(r.body.story.slides, ['hook', 'story', 'twist', 'reveal', 'together']) && /bring someone you can laugh with/i.test(r.body.story.together.text ?? ''), JSON.stringify(r.body.story?.slides));
check('Together never adds anything else: no extra fields beyond the terms', r.body.story.together.enabled === true && r.body.story.together.terms_accepted === true);
const opts = (await call('GET', `/api/lg/checkout/intent/${i3}/wrapped`)).body.options;
check('options expose Together availability only for a verified Gift', opts?.together_available === true && (await call('GET', `/api/lg/checkout/intent/${i1}/wrapped`)).body.options?.together_available === false);

console.log('\n-- Language: no automatic fallback --');
const { data: tpl } = await supabaseAdmin.from('wrapped_story_templates').select('id, story_number').eq('story_number', 900004).single(); // Birthday + dry (only story)
await supabaseAdmin.from('wrapped_story_contents').update({ status: 'draft' }).eq('story_id', tpl.id).eq('locale', 'en');
check('deactivating only the EN text removes the vibe for EN buyers', !keys(await vibes('gw_birthday', 'en')).includes('dry'));
check('...but NL buyers still have it (languages are independent)', keys(await vibes('gw_birthday', 'nl')).includes('dry'));
r = await put(await newIntent(plainGift), { wish_key: 'gw_birthday', vibe_key: 'dry' });
check('an EN buyer cannot get the story at all: no fallback to the Dutch text (409 story_unavailable)', r.status === 409 && r.body.error === 'story_unavailable', JSON.stringify(r.body));
await supabaseAdmin.from('wrapped_story_contents').update({ status: 'active' }).eq('story_id', tpl.id).eq('locale', 'en');

console.log('\n-- Payment: the previewed story is locked and frozen --');
const i4 = await newIntent(plainGift);
await put(i4, { wish_key: 'gw_get_well', vibe_key: 'encouraging', sender_name: 'Alex' });
const locked = (await call('GET', `/api/lg/checkout/intent/${i4}/wrapped`)).body.story;
const { data: tpl2 } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('story_number', locked.story.story_number).single();
await supabaseAdmin.from('wrapped_story_contents').update({ status: 'draft' }).eq('story_id', tpl2.id).eq('locale', 'en');
r = await call('POST', `/api/lg/checkout/intent/${i4}/pay`, { recipient_email_confirm: RECIPIENT }, { 'Idempotency-Key': crypto.randomUUID() });
check('a story switched off after the preview stops the payment (409), never replaced silently', r.status === 409 && ['story_unavailable'].includes(r.body.error), JSON.stringify(r.body));
await supabaseAdmin.from('wrapped_story_contents').update({ status: 'active' }).eq('story_id', tpl2.id).eq('locale', 'en');
const { data: live } = await supabaseAdmin.from('wrapped_story_contents').select('content_version').eq('story_id', tpl2.id).eq('locale', 'en').single();
await supabaseAdmin.from('wrapped_story_contents').update({ twist: '[TEST] edited twist after the preview', content_version: live.content_version + 1 }).eq('story_id', tpl2.id).eq('locale', 'en');
r = await call('POST', `/api/lg/checkout/intent/${i4}/pay`, { recipient_email_confirm: RECIPIENT }, { 'Idempotency-Key': crypto.randomUUID() });
check('a story EDITED after the preview asks the buyer to confirm the new version (409 wrapped_story_changed)', r.status === 409 && r.body.error === 'wrapped_story_changed', JSON.stringify(r.body));
const reconfirmed = await put(i4, { wish_key: 'gw_get_well', vibe_key: 'encouraging' });
check('the buyer confirms: the preview now holds the edited text', reconfirmed.status === 200 && /edited twist/.test(reconfirmed.body.story.story.twist), JSON.stringify(reconfirmed.body).slice(0, 200));
r = await call('POST', `/api/lg/checkout/intent/${i4}/pay`, { recipient_email_confirm: RECIPIENT }, { 'Idempotency-Key': crypto.randomUUID() });
check('payment starts for the confirmed story', r.status === 200 && !!r.body.checkoutUrl, JSON.stringify(r.body));
const paymentId = r.body.payment_id;
const { data: prow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
const mollie = await mollieClient.payments.get(prow.mollie_payment_id);
await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
const { data: inst } = await supabaseAdmin.from('gift_instances').select('id, secure_token, wrapped_story_id, card_style').eq('payment_id', paymentId).single();
check('the paid Gift is a Wrapped Gift tied to the story that was confirmed', inst.card_style === 'wrapped' && !!inst.wrapped_story_id);
await supabaseAdmin.from('wrapped_story_contents').update({ twist: '[TEST] changed AGAIN after payment', status: 'draft' }).eq('story_id', tpl2.id).eq('locale', 'en');
const reveal = await call('GET', `/api/lg/reveal/${inst.secure_token}`);
const rs = reveal.body.story;
check('editing or deactivating the story after payment does NOT change the bought Gift', /edited twist after the preview/.test(rs?.story?.twist ?? '') && !/AGAIN/.test(rs?.story?.twist ?? ''), JSON.stringify(rs?.story));
check('the recipient sees the four slides and no payment data', same(rs?.slides, ['hook', 'story', 'twist', 'reveal']) && rs.prices === undefined && rs.gift?.title_en);
await supabaseAdmin.from('wrapped_story_contents').update({ status: 'active' }).eq('story_id', tpl2.id).eq('locale', 'en');

console.log('\n-- Draft / incomplete / test stories --');
const { data: official } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('story_number', 3).single(); // official Verjaardag - Droog: stays DRAFT
const bad = await supabaseAdmin.from('wrapped_story_contents').update({ status: 'active' }).eq('story_id', official.id).eq('locale', 'nl');
check('the database refuses to activate an EMPTY story (incomplete cannot be live)', !!bad.error, bad.error?.message);
const { count: officialActive } = await supabaseAdmin.from('wrapped_story_contents').select('*', { count: 'exact', head: true }).eq('status', 'active').in('story_id', (await supabaseAdmin.from('wrapped_story_templates').select('id').eq('is_test', false)).data.map((t) => t.id));
check('none of the 45 official stories is approved or active yet (all stay Draft)', officialActive === 0, String(officialActive));
const { count: officialCount } = await supabaseAdmin.from('wrapped_story_templates').select('*', { count: 'exact', head: true }).eq('is_test', false);
check('the 45 official records exist with permanent numbers', officialCount === 45, String(officialCount));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
