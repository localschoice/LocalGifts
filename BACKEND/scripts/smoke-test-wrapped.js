/**
 * scripts/smoke-test-wrapped.js
 *
 * Gift Wrapped (#52 part B, updated for the Master V2 story engine: Wish + vibe + library story, slides hook/story/twist/reveal[/together][/video]) - live checks of the Wrapped backend: server-side video validation and the video fee, the story
 * snapshot (versions, hash, immutability), vibe rules, Together eligibility, the payment-time re-check, the lock to the paid Gift and
 * the recipient reveal. Same technique as smoke-test-delivery-methods.js (real backend, real Mollie test payments, paid step via the
 * webhook handler). Needs LG_WRAPPED_ENABLED=true on the running backend and ffmpeg on this machine (for the video samples).
 * Writes "[SMOKE TEST]" rows; the uploaded sample videos are removed at the end.
 *
 * Usage: node scripts/smoke-test-wrapped.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { readFileSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { uploadVideoViaApi } from './lib/uploadVideoViaApi.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const BUYER = `delivered+lg-wrapped-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-wrapped-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${APP}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const createIntent = (b) => call('POST', '/api/lg/checkout/intent', b);
const patchIntent = (id, b) => call('PATCH', `/api/lg/checkout/intent/${id}`, b);
const putStory = (id, b) => call('PUT', `/api/lg/checkout/intent/${id}/wrapped`, { wish_key: 'gw_birthday', vibe_key: 'funny', ...b }); // staging TEST stories: Birthday has funny, cheeky, dry, celebratory, mysterious
const getStory = (id) => call('GET', `/api/lg/checkout/intent/${id}/wrapped`);
const pay = (id, b = {}) => call('POST', `/api/lg/checkout/intent/${id}/pay`, b, { 'Idempotency-Key': crypto.randomUUID() });
async function complete(paymentId) {
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', paymentId).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: paymentId, status: 'paid', metadata: mollie.metadata });
}

// ---- fixtures
const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Wrapped ${RUN}`, slug: `smoke-test-wrapped-${RUN}`, category: 'Bar & Café', description_nl: 'Test', description_en: 'Test',
  address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const mkGift = async (extra) => (await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink', price_cents: 6900,
  offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published', ...extra,
}).select().single()).data;
const plainGift = await mkGift({});
const togetherGift = await mkGift({ together_eligible: 'yes', together_terms_en: 'Both of you must be present.', together_terms_nl: 'Jullie moeten er allebei bij zijn.' });
const base = (gift) => ({ gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER, delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'wrapped' });

// ---- sample videos (ffmpeg)
const dir = mkdtempSync(join(tmpdir(), 'lg-wrapped-'));
let haveFfmpeg = true;
try {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'ok.mp4')]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-t', '40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'long.mp4')]);
} catch { haveFfmpeg = false; }
const uploadedUrls = [];
async function upload(file, type, intentId) {
  const res = await uploadVideoViaApi({ api: APP, intentId, bytes: readFileSync(file), contentType: type });
  if (res.body.url) uploadedUrls.push(res.body.url);
  return res;
}

try {
  console.log('\n-- Vibes API --');
  let r = await call('GET', '/api/lg/wrapped/vibes?wish=gw_i_love_you&locale=nl');
  check('"I love you" offers only vibes that have an active story (romantic, sweet) and no confirmation rule', JSON.stringify((r.body.vibes ?? []).map((v) => v.key).sort()) === '["romantic","sweet"]' && r.body.limits?.message_max === 280, JSON.stringify(r.body).slice(0, 200));

  console.log('\n-- Classic orders are untouched --');
  r = await createIntent({ ...base(plainGift), card_style: 'classic' });
  check('a Classic intent has no story and refuses the story endpoint', r.status === 201 && (await putStory(r.body.intent_id, {})).status === 400, JSON.stringify(r.body));

  console.log('\n-- Story draft, versions and the hash --');
  r = await createIntent(base(plainGift));
  check('Wrapped intent created (card_style wrapped, fee 1.99)', r.status === 201 && r.body.card_style === 'wrapped' && r.body.service_fee_cents === 199, JSON.stringify(r.body));
  const intent1 = r.body.intent_id;
  let s1 = await putStory(intent1, {});
  check('first save: version 1, Standard mode, 4 slides, the chosen vibe', s1.status === 200 && s1.body.story.version === 1 && s1.body.story.mode === 'standard' && s1.body.story.slides.length === 4 && s1.body.story.vibe_key === 'funny', JSON.stringify(s1.body).slice(0, 300));
  check('the Gift reveal data comes from the server (merchant, type, conditions)', s1.body.story.gift.merchant.name === location.name && s1.body.story.gift.type === 'offer' && s1.body.story.gift.conditions_en === 'For 2.', JSON.stringify(s1.body.story.gift));
  const s1b = await putStory(intent1, {});
  check('saving the same content again does NOT create a new version', s1b.body.story.version === 1 && s1b.body.created === false, JSON.stringify(s1b.body).slice(0, 120));
  const s2 = await putStory(intent1, { sender_name: 'Alex' });
  check('changing content creates version 2 (the same story and vibe are kept)', s2.body.story.version === 2 && s2.body.story.vibe_key === 'funny' && s2.body.story.sender_name === 'Alex' && s2.body.story.story.story_number === s1.body.story.story.story_number, JSON.stringify(s2.body).slice(0, 200));
  const cur = await getStory(intent1);
  check('GET returns the latest version', cur.body.story.version === 2 && cur.body.story.content_hash === s2.body.story.content_hash);

  console.log('\n-- Names and message limits --');
  r = await putStory(intent1, { sender_name: 'x'.repeat(51) });
  check('names over 50 characters are refused', r.status === 400 && r.body.error === 'name_too_long', JSON.stringify(r.body));
  r = await patchIntent(intent1, { ...base(plainGift), personal_message: 'm'.repeat(281) });
  check('a message over 280 characters is refused', r.status === 400, JSON.stringify(r.body));
  r = await patchIntent(intent1, { ...base(plainGift), personal_message: 'm'.repeat(280) });
  check('a message of exactly 280 characters is accepted', r.status === 200, JSON.stringify(r.body));

  console.log('\n-- Together (Gift verified by Admin + story Together text + opt-in) --');
  r = await putStory(intent1, { together: true });
  check('Together is refused for a Gift that is not confirmed Together-eligible', r.status === 400 && r.body.error === 'together_not_available', JSON.stringify(r.body));
  const intentT = (await createIntent(base(togetherGift))).body.intent_id;
  r = await putStory(intentT, { vibe_key: 'cheeky', together: true, together_terms_accepted: true });
  check('"yes" from the business is not enough: Admin must verify first', r.status === 400 && r.body.error === 'together_not_available', JSON.stringify(r.body));
  await supabaseAdmin.from('gifts').update({ together_verified_at: new Date().toISOString() }).eq('id', togetherGift.id);
  r = await putStory(intentT, { vibe_key: 'cheeky', together: true });
  check('Together needs the extra terms to be accepted', r.status === 400 && r.body.error === 'together_terms_required', JSON.stringify(r.body));
  r = await putStory(intentT, { vibe_key: 'cheeky', together: true, together_terms_accepted: true });
  check('Together on a verified Gift with a Together story: Together mode, 5 slides, reveal on 4, Together on 5', r.status === 200 && r.body.story.mode === 'together' && JSON.stringify(r.body.story.slides) === '["hook","story","twist","reveal","together"]', JSON.stringify(r.body).slice(0, 220));
  await supabaseAdmin.from('gifts').update({ together_eligible: 'unknown' }).eq('id', togetherGift.id);
  r = await pay(intentT, { recipient_email_confirm: RECIPIENT });
  check('if Together stops being confirmed before payment, paying is refused', r.status === 400 && r.body.error === 'together_not_available', JSON.stringify(r.body));
  await supabaseAdmin.from('gifts').update({ together_eligible: 'yes' }).eq('id', togetherGift.id);

  console.log('\n-- Video: validated on the server, fee only after validation --');
  r = await patchIntent(intent1, { ...base(plainGift), video_message_url: 'https://example.com/not-ours.mp4' });
  check('a video URL the server never validated is refused (no fee)', r.status === 400 && r.body.code === 'video_not_validated', JSON.stringify(r.body));
  if (haveFfmpeg) {
    const tooLong = await upload(join(dir, 'long.mp4'), 'video/mp4', intent1);
    check('a 40 second video is rejected (422 video_too_long)', tooLong.status === 422 && tooLong.body.error === 'video_too_long', JSON.stringify(tooLong.body));
    const fake = await uploadVideoViaApi({ api: APP, intentId: intent1, bytes: crypto.randomBytes(5000), contentType: 'video/mp4' });
    check('a file that is not really a video is rejected (422 video_unreadable)', fake.status === 422 && fake.body.error === 'video_unreadable', JSON.stringify(fake.body));
    const ok = await upload(join(dir, 'ok.mp4'), 'video/mp4', intent1);
    check('a 5 second MP4 is accepted and measured', ok.status === 200 && ok.body.validated === true && ok.body.duration_seconds > 4.9 && ok.body.duration_seconds < 5.2, JSON.stringify(ok.body));
    r = await patchIntent(intent1, { ...base(plainGift), video_message_url: ok.body.url, personal_message: 'Hi!' });
    check('the validated video can be attached and the 0.99 fee appears: 69.00 + 1.99 + 0.99 = 71.98', r.status === 200 && r.body.video_fee_cents === 99 && r.body.amount_cents === 7198, JSON.stringify(r.body));
    r = await putStory(intent1, { vibe_key: 'celebratory' });
    check('the story carries the validated video (duration known, served as a signed link) and it is the LAST slide', r.body.story.video?.url?.includes(ok.body.url.split('/gift-videos/')[1]) && r.body.story.video.duration_seconds > 4.9 && r.body.story.slides.at(-1) === 'video', JSON.stringify(r.body.story.video));
    r = await patchIntent(intent1, { ...base(plainGift), video_message_url: null, personal_message: 'Hi!' });
    check('removing the video removes the charge: back to 70.99', r.status === 200 && r.body.video_fee_cents === 0 && r.body.amount_cents === 7099, JSON.stringify(r.body));
    r = await putStory(intent1, { vibe_key: 'celebratory' });
    check('and the story no longer has a video (and no video slide)', r.body.story.video === null && !r.body.story.slides.includes('video'), JSON.stringify(r.body.story.video));
  } else {
    console.log('  (ffmpeg not found: video upload checks skipped)');
  }

  console.log('\n-- Snapshot is immutable --');
  const { error: updErr } = await supabaseAdmin.from('wrapped_stories').update({ snapshot: { hacked: true } }).eq('id', s1.body.story.id);
  check('the database refuses to change a stored story', !!updErr && /immutable/i.test(updErr.message), updErr?.message);

  console.log('\n-- Payment --');
  const fresh = (await createIntent(base(plainGift))).body.intent_id;
  r = await pay(fresh, { recipient_email_confirm: RECIPIENT });
  check('paying a Wrapped order without a previewed story is refused', r.status === 400 && r.body.error === 'wrapped_story_required', JSON.stringify(r.body));
  const saved = await putStory(fresh, { vibe_key: 'dry' });
  await supabaseAdmin.from('gifts').update({ price_cents: 7500 }).eq('id', plainGift.id); // the Gift gets more expensive after the preview
  r = await pay(fresh, { recipient_email_confirm: RECIPIENT });
  check('if the price changed since the preview, paying asks the buyer to confirm the new version (409)', r.status === 409 && r.body.error === 'wrapped_story_changed', JSON.stringify(r.body));
  const after = await getStory(fresh);
  check('...and a new story version holds the new price', after.body.story.version === saved.body.story.version + 1 && after.body.story.prices.gift_cents === 7500, JSON.stringify(after.body.story.prices));
  await supabaseAdmin.from('gifts').update({ price_cents: 6900 }).eq('id', plainGift.id);
  // simplest honest path: confirm again after the change is reverted -> a third version, then pay
  await putStory(fresh, { vibe_key: 'dry' });
  r = await pay(fresh, { recipient_email_confirm: RECIPIENT });
  check('after confirming, payment starts', r.status === 200 && !!r.body.checkoutUrl, JSON.stringify(r.body));
  const paymentId = r.body.payment_id;
  r = await putStory(fresh, { vibe_key: 'funny' });
  check('once paying has started, the story can no longer be edited (409)', r.status === 409, JSON.stringify(r.body));
  await complete(paymentId);
  const { data: inst } = await supabaseAdmin.from('gift_instances').select('id, card_style, wrapped_story_id, secure_token, status').eq('payment_id', paymentId).single();
  const finalStory = (await getStory(fresh)).body.story;
  check('the paid Gift is a Wrapped Gift tied to the exact story that was previewed', inst.card_style === 'wrapped' && inst.wrapped_story_id === finalStory.id, JSON.stringify({ inst, story: finalStory.id }));
  const { data: locked } = await supabaseAdmin.from('wrapped_stories').select('gift_instance_id').eq('id', finalStory.id).single();
  check('the story row is linked to the paid Gift', locked.gift_instance_id === inst.id);

  console.log('\n-- Recipient --');
  const teaser = await call('GET', `/api/lg/reveal/${inst.secure_token}/teaser`);
  check('the teaser says this is a Wrapped gift but carries no story or gift details', teaser.body.card_style === 'wrapped' && !teaser.body.story && !teaser.body.gift, JSON.stringify(teaser.body).slice(0, 200));
  const reveal = await call('GET', `/api/lg/reveal/${inst.secure_token}`);
  check('the reveal returns the exact stored story', reveal.body.card_style === 'wrapped' && reveal.body.story?.content_hash === finalStory.content_hash && reveal.body.story.vibe_key === 'dry', JSON.stringify(reveal.body.story ?? {}).slice(0, 200));
  check('the recipient never receives what the buyer paid', reveal.body.story && !('prices' in reveal.body.story), JSON.stringify(Object.keys(reveal.body.story ?? {})));
  check('the story shows the Gift as it was when bought (69.00 gift price stays out, conditions in)', reveal.body.story?.gift?.conditions_en === 'For 2.');
  // a Classic order still reveals as before
  const classic = (await createIntent({ ...base(plainGift), card_style: 'classic' })).body.intent_id;
  const cp = await pay(classic, { recipient_email_confirm: RECIPIENT });
  await complete(cp.body.payment_id);
  const { data: cinst } = await supabaseAdmin.from('gift_instances').select('secure_token').eq('payment_id', cp.body.payment_id).single();
  const creveal = await call('GET', `/api/lg/reveal/${cinst.secure_token}`);
  check('a Classic order reveals exactly as before (card_style classic, no story)', creveal.body.card_style === 'classic' && creveal.body.story === null, JSON.stringify(creveal.body).slice(0, 160));
} catch (e) {
  fail++;
  console.log('  ERROR', e.message);
} finally {
  for (const url of uploadedUrls) {
    const path = url.split('/gift-videos/')[1];
    if (path) await supabaseAdmin.storage.from('gift-videos').remove([path]);
    await supabaseAdmin.from('gift_video_assets').delete().eq('url', url);
  }
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
