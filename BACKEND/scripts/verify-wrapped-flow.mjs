/**
 * scripts/verify-wrapped-flow.mjs
 *
 * Gift Wrapped (#52, Master V2 story engine: Wish + vibe + library story, hook / story / twist / reveal [/ together] [/ video]) - real-browser walk through the whole customer journey: choose the Wrapped Giftcard, personalise
 * (vibe rules, Romantic confirmation, Together, video), preview the story, review on Payment, pay (the paid step is completed through
 * the webhook handler, never through Mollie's UI), then open the secure link as a GUEST recipient: landing, story, Gift Received, replay.
 * Needs: backend with LG_WRAPPED_ENABLED=true, frontend on :3000, ffmpeg (sample videos). Uses a real Gift on the dev database
 * ("Chef's Tasting Menu for Two", Together temporarily switched on and restored), and removes what it creates where possible.
 */
import 'dotenv/config';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = 'http://localhost:3000';
const API = 'http://localhost:3001';
const RUN = Date.now();
const BUYER = `delivered+lg-wrapped-ui-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-wrapped-ui-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };

const { data: gift } = await supabaseAdmin.from('gifts').select('id, together_eligible, together_terms_en, together_terms_nl, together_verified_at, title_en').eq('id', '289050ef-1bcd-4a51-959d-aee94282fc3a').limit(1).single(); // the Chef's tasting menu (its English title was edited to "Chefs proefmenu voor twee")
await supabaseAdmin.from('gifts').update({ together_eligible: 'yes', together_terms_en: 'Both of you must be present.', together_terms_nl: 'Jullie moeten er allebei bij zijn.', together_verified_at: new Date().toISOString() }).eq('id', gift.id);

const dir = mkdtempSync(join(tmpdir(), 'lg-wrapped-ui-'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'ok.mp4')]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-t', '40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'long.mp4')]);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
await ctx.addInitScript(() => {
  try {
    sessionStorage.setItem('lg-intro-seen', '1');
    if (!localStorage.getItem('lg_locale')) localStorage.setItem('lg_locale', 'en');
    // Give wizard answers: a gift for a birthday (goal Celebrate / wish Birthday)
    sessionStorage.setItem('lg-give-answers', JSON.stringify({ state: { goal: 'goal_celebrate', goalWish: 'gw_birthday', recipientName: '' }, version: 0 }));
  } catch { /* ignore */ }
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
const slideIndex = async () => Number(await page.locator('[role="progressbar"]').first().getAttribute('aria-valuenow'));
const playerText = async () => (await page.locator('[data-testid="wrapped-player"]').innerText()).replace(/\s+/g, ' ');
const uploadedUrls = [];

let intentId = null;
try {
  console.log('\n-- Personalise: the choice --');
  await page.goto(`${APP}/checkout/${gift.id}/personalise/now`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#recipientName', { timeout: 60000 });
  await page.waitForSelector('[data-testid="card-style-choice"]', { timeout: 20000 });
  check('the Classic / Wrapped choice is shown, both at EUR 1.99', (await page.locator('[data-testid="card-style-choice"]').innerText()).match(/1[.,]99/g)?.length === 2);
  check('Classic is the default and shows no Wrapped section', (await page.locator('[data-testid="wrapped-personalise"]').count()) === 0);
  await page.click('[data-testid="card-style-wrapped"]');
  await page.waitForSelector('[data-testid="wrapped-personalise"]', { timeout: 20000 });
  check('choosing Wrapped shows the Wrapped personalisation', true);
  check('the Classic card preview is replaced by the story preview', (await page.getByText('Preview the card').count()) === 0);
  await page.waitForTimeout(1500);
  const fee = await page.locator('[data-testid="card-fee-label"]').first().innerText();
  check('the fee line becomes "Wrapped Giftcard"', /Wrapped Giftcard/.test(fee), fee);

  console.log('\n-- Wish, then vibe (same screen; the Wish from Give is reused) --');
  await page.waitForSelector('[data-testid="wrapped-wish-selected"]', { timeout: 30000 });
  check('the Wish picked in Give (Birthday) is reused automatically, no separate Wish page', /Birthday/i.test(await page.locator('[data-testid="wrapped-wish"]').innerText()) && !/\/give/.test(page.url()));
  await page.waitForSelector('[data-testid="wrapped-vibes"] [role=radio]', { timeout: 30000 });
  const vibeKeys = (await page.locator('[data-testid="wrapped-vibes"] [role=radio]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('wrapped-vibe-', '')))).sort();
  check('only vibes with an active story for Birthday are offered', JSON.stringify(vibeKeys) === JSON.stringify(['celebratory', 'cheeky', 'dry', 'funny', 'mysterious']), JSON.stringify(vibeKeys));
  check('no Romantic confirmation step exists any more', (await page.locator('[data-testid="wrapped-romantic-confirm"]').count()) === 0);
  check('no vibe is preselected', (await page.locator('[data-testid="wrapped-vibes"] [role=radio][aria-checked="true"]').count()) === 0);
  await page.click('[data-testid="wrapped-vibe-funny"]');
  await page.waitForTimeout(800);
  check('Another Story is offered for Funny (two stories exist)', (await page.locator('[data-testid="wrapped-another-story"]').count()) === 1);
  await page.click('[data-testid="wrapped-vibe-cheeky"]');
  await page.waitForTimeout(800);
  check('Another Story is NOT offered for Cheeky (only one story)', (await page.locator('[data-testid="wrapped-another-story"]').count()) === 0);
  check('the chosen vibe is marked selected', (await page.locator('[data-testid="wrapped-vibe-cheeky"]').getAttribute('aria-checked')) === 'true');

  console.log('\n-- Names, message, Together --');
  await page.fill('#wrappedSenderName', 'Alex');
  await page.fill('#recipientName', 'Sam');
  await page.fill('#recipientEmail', RECIPIENT);
  await page.fill('#recipientEmailConfirm', RECIPIENT);
  await page.fill('#personalMessage', 'Happy birthday Sam! Dinner is on me, and I cannot wait.');
  check('the message counter allows 280', /\/280/.test(await page.locator('label[for="personalMessage"]').locator('xpath=..').innerText()));
  await page.getByRole('button', { name: /^Birthday/ }).first().click();
  check('Together is offered because the Gift confirms it', (await page.locator('[data-testid="wrapped-together"]').count()) === 1);
  await page.check('[data-testid="wrapped-together-toggle"]');
  check('the Gift\'s extra terms must be accepted', (await page.locator('[data-testid="wrapped-together-terms"]').count()) === 1);

  console.log('\n-- Video --');
  await page.setInputFiles('#video-message-input', join(dir, 'long.mp4'));
  await page.waitForSelector('[data-testid="video-error"]', { timeout: 30000 });
  const err = await page.locator('[data-testid="video-error"]').innerText();
  check('a video over 30 seconds is rejected with a clear message and two ways out', /30 seconds|longer/i.test(err) && (await page.locator('[data-testid="video-retry"]').count()) === 1 && (await page.locator('[data-testid="video-skip"]').count()) === 1, err);
  await page.click('[data-testid="video-skip"]');
  await page.setInputFiles('#video-message-input', join(dir, 'ok.mp4'));
  await page.waitForSelector('video', { timeout: 60000 });
  check('a valid video is accepted', true);
  await page.waitForTimeout(800);

  console.log('\n-- Preview: Together + video (6 slides: hook, story, twist, reveal, together, video) --');
  await page.check('[data-testid="wrapped-together-terms"]');
  await page.click('[data-testid="wrapped-preview-button"]');
  await page.waitForSelector('[data-testid="wrapped-player"]', { timeout: 30000 });
  check('the preview is labelled "Preview"', (await page.locator('[data-testid="wrapped-preview-label"]').count()) === 1);
  check('slide 1 is the hook for the recipient from the sender', (await slideIndex()) === 1 && /sam/i.test(await playerText()) && /alex/i.test(await playerText()));
  check('the story text is the library story', (await page.locator('[data-testid="wrapped-hook"]').innerText()).length > 20);
  check('the gift is NOT disclosed on slide 1', !/Chef/.test(await playerText()));
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  check('slide 2 is the story, with the personal message as a separate card', (await slideIndex()) === 2 && (await page.locator('[data-testid="wrapped-story-text"]').count()) >= 1 && /Dinner is on me/.test(await page.locator('[data-testid="wrapped-message"]').innerText()));
  check('the video is NOT on slide 2 (it is always the last slide)', (await page.locator('[data-testid="wrapped-slide-story"] [data-testid="wrapped-play-video"]').count()) === 0);
  check('the gift is NOT disclosed on slide 2', !/Chef/.test(await page.evaluate(() => [...document.querySelectorAll('[data-sec]:not([inert])')].map((e) => e.innerText).join(' '))));
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  check('slide 3 is the twist, still without the gift', (await slideIndex()) === 3 && (await page.locator('[data-testid="wrapped-twist"]').count()) >= 1 && !/Chef/.test(await page.evaluate(() => [...document.querySelectorAll('[data-sec]:not([inert])')].map((e) => e.innerText).join(' '))));
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  check('slide 4 reveals the verified gift (ALWAYS slide 4), with the reveal lead', (await slideIndex()) === 4 && /Chef/.test(await page.locator('[data-testid="wrapped-gift-title"]').innerText()) && (await page.locator('[data-testid="wrapped-reveal-lead"]').count()) >= 1);
  check('the Offer is described as a fixed arrangement, not credit', /fixed arrangement/i.test(await playerText()) && !/credit to spend/i.test(await playerText()));
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  check('slide 5 is Together (after the reveal), showing the story own Together text', (await slideIndex()) === 5 && /bring someone you can laugh with/i.test(await page.locator('[data-testid="wrapped-slide-together"]').innerText()));
  check('Together adds nothing: no extra credit, booking or date', /no extra credit/i.test(await playerText()));
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  check('slide 6 is the video, ALWAYS last (after Together)', (await slideIndex()) === 6 && (await page.locator('[data-testid="wrapped-next"]').count()) === 0);
  check('the video does not play by itself (tap to play)', (await page.locator('[data-testid="wrapped-play-video"]').count()) === 1 && (await page.locator('[data-testid="wrapped-video"]').count()) === 0);
  await page.click('[data-testid="wrapped-play-video"]');
  check('tapping play starts the video', (await page.locator('[data-testid="wrapped-video"]').count()) === 1);
  await page.locator('[data-testid="wrapped-back"]').dispatchEvent('click'); await page.waitForTimeout(1500); // the Next dev badge sits over this corner in dev
  check('Back goes to the previous slide', (await slideIndex()) === 5);
  await page.click('[data-testid="wrapped-next"]'); await page.waitForTimeout(1500);
  await page.click('[data-testid="wrapped-replay"]'); await page.waitForTimeout(1500);
  check('Replay returns to slide 1', (await slideIndex()) === 1);
  await page.click('[data-testid="wrapped-skip"]'); await page.waitForTimeout(1500);
  check('Skip jumps to the last slide', (await slideIndex()) === 6);
  await page.keyboard.press('Escape');
  check('Escape closes the preview', (await page.locator('[data-testid="wrapped-player"]').count()) === 0);

  console.log('\n-- Preview: video only (5 slides: video is slide 5) --');
  await page.uncheck('[data-testid="wrapped-together-toggle"]');
  await page.click('[data-testid="wrapped-preview-button"]');
  await page.waitForSelector('[data-testid="wrapped-player"]');
  await page.click('[data-testid="wrapped-skip"]'); await page.waitForTimeout(1500);
  check('without Together the video is slide 5, the last', (await slideIndex()) === 5 && (await page.locator('[data-testid="wrapped-play-video"]').count()) === 1);
  await page.locator('[data-testid="wrapped-back"]').dispatchEvent('click'); await page.waitForTimeout(1500);
  check('the gift is still revealed on slide 4', (await slideIndex()) === 4 && /Chef/.test(await page.locator('[data-testid="wrapped-gift-title"]').innerText()));
  await page.locator('[data-testid="wrapped-back"]').dispatchEvent('click'); await page.waitForTimeout(1500);
  check('slide 3 (twist) shows nothing about the Gift', (await slideIndex()) === 3 && !/Chef/.test(await page.evaluate(() => [...document.querySelectorAll('[data-sec]:not([inert])')].map((e) => e.innerText).join(' '))));
  await page.click('[data-testid="wrapped-close"]');

  console.log('\n-- Payment --');
  await page.check('#detailsConfirmed');
  await page.getByRole('button', { name: /Continue to payment/ }).first().click();
  await page.waitForURL(/\/payment/, { timeout: 60000 });
  await page.waitForSelector('[data-testid="review-card-wrapped"]', { timeout: 30000 });
  check('the +0.99 video fee is part of the total on Payment (gift + 1.99 card + 0.99 video)', /0[.,]99/.test(await page.locator('body').innerText()));
  check('Payment shows the Wrapped Giftcard and the fee line', /Wrapped Giftcard/.test(await page.locator('[data-testid="review-card-wrapped"]').innerText()) && /Wrapped Giftcard/.test(await page.locator('[data-testid="card-fee-label"]').first().innerText()));
  await page.click('[data-testid="review-wrapped-preview"]');
  await page.waitForSelector('[data-testid="wrapped-player"]');
  check('the story can be watched again before paying', (await slideIndex()) === 1);
  await page.click('[data-testid="wrapped-close"]');
  // the intent id lives in the checkout session storage of this page
  intentId = await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) { const m = k.match(/lg-recipient-confirm:(.+)/); if (m) return m[1]; } return null; });
  check('the intent exists', !!intentId);

  // pay through the API + webhook handler (never through Mollie's UI)
  await supabaseAdmin.from('lg_checkout_intents').update({ buyer_email: BUYER, buyer_name: 'Alex' }).eq('id', intentId); // the page asks for this on its Pay button
  const payRes = await fetch(`${API}/api/lg/checkout/intent/${intentId}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ recipient_email_confirm: RECIPIENT }) });
  const payBody = await payRes.json();
  check('payment starts for the previewed story', payRes.status === 200, JSON.stringify(payBody));
  const { data: row } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', payBody.payment_id).single();
  const mollie = await mollieClient.payments.get(row.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: payBody.payment_id, status: 'paid', metadata: mollie.metadata });
  const { data: inst } = await supabaseAdmin.from('gift_instances').select('secure_token, card_style, wrapped_story_id').eq('payment_id', payBody.payment_id).single();
  check('the paid Gift is a Wrapped gift with its story', inst.card_style === 'wrapped' && !!inst.wrapped_story_id);
  const { data: urlRow } = await supabaseAdmin.from('lg_checkout_intents').select('video_message_url').eq('id', intentId).single();
  if (urlRow?.video_message_url) uploadedUrls.push(urlRow.video_message_url);

  console.log('\n-- The recipient opens the link as a guest --');
  const rctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await rctx.addInitScript(() => { try { sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg_locale', 'en'); } catch { /* ignore */ } });
  const rp = await rctx.newPage();
  rp.on('pageerror', (e) => console.log('PAGEERROR(recipient)', e.message.slice(0, 200)));
  await rp.goto(`${APP}/gifts/reveal/${inst.secure_token}`, { waitUntil: 'networkidle' });
  await rp.waitForSelector('[data-testid="wrapped-landing"]', { timeout: 60000 });
  const landing = await rp.locator('[data-testid="wrapped-landing"]').innerText();
  check('guest landing: "Alex has a gift for you", and no gift details', /Alex has a gift for you/.test(landing) && !/Chef/.test(landing));
  await rp.click('[data-testid="wrapped-landing-open"]');
  await rp.waitForSelector('[data-testid="wrapped-player"]', { timeout: 30000 });
  check('no preview label for the recipient', (await rp.locator('[data-testid="wrapped-preview-label"]').count()) === 0);
  const rSlide = async () => Number(await rp.locator('[role="progressbar"]').first().getAttribute('aria-valuenow'));
  check('the story starts on slide 1 and nothing advances by itself', (await rSlide()) === 1);
  await rp.waitForTimeout(2500);
  check('still on slide 1 after waiting (no auto-advance)', (await rSlide()) === 1);
  await rp.click('[data-testid="wrapped-skip"]'); await rp.waitForTimeout(1500);
  check('Skip goes to the last slide: the video (slide 5 without Together)', (await rSlide()) === 5 && (await rp.locator('[data-testid="wrapped-play-video"]').count()) === 1);
  await rp.locator('[data-testid="wrapped-back"]').dispatchEvent('click'); await rp.waitForTimeout(1500);
  check('the Gift is revealed on slide 4 with the merchant', (await rSlide()) === 4 && /Chef/.test(await rp.locator('[data-testid="wrapped-gift-title"]').innerText()) && /Loci/.test(await rp.locator('[data-testid="wrapped-player"]').innerText()));
  check('the recipient sees nothing about what was paid', !/€\s?116|116[.,]99|1[.,]99/.test(await rp.locator('[data-testid="wrapped-player"]').innerText()));
  await rp.click('[data-testid="wrapped-next"]'); await rp.waitForTimeout(1500);
  await rp.click('[data-testid="wrapped-finish"]');
  await rp.waitForTimeout(1500);
  const after = await rp.locator('body').innerText();
  check('after the story the recipient lands on the usual Gift Received screen', (await rp.locator('[data-testid="wrapped-player"]').count()) === 0 && /Chef/.test(after), after.slice(0, 200));
  check('the story can be replayed from there', (await rp.locator('[data-testid="wrapped-replay-story"]').count()) === 1);
  await rp.click('[data-testid="wrapped-replay-story"]');
  await rp.waitForSelector('[data-testid="wrapped-player"]');
  check('replay starts again at slide 1', (await rSlide()) === 1);
  await rctx.close();
} catch (e) {
  fail++;
  console.log('  ERROR', String(e.message).split('\n').slice(0, 5).join(' | '));
  try { console.log('  URL', page.url()); await page.screenshot({ path: 'wrapped-debug.png' }); } catch { /* gone */ }
} finally {
  await browser.close();
  await supabaseAdmin.from('gifts').update({ together_eligible: gift.together_eligible, together_terms_en: gift.together_terms_en, together_terms_nl: gift.together_terms_nl, together_verified_at: gift.together_verified_at }).eq('id', gift.id);
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
