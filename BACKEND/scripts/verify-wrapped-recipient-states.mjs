/**
 * scripts/verify-wrapped-recipient-states.mjs
 *
 * Gift Wrapped 2.0 (#52, "part D": recipient and redemption states) - real-browser verification of what a recipient sees when a
 * Wrapped link is not in its normal "open it" state, and of cross-account claim blocking:
 *   invalid link, used, expired, refunded, cancelled (each with and without the Wrapped replay), a gift already saved to another
 *   account, the sender trying to claim their own gift, the rightful recipient claiming it (idempotent), a guest opening the link,
 *   plus the same screens in Dutch.
 * One real paid Wrapped Gift is created through the API + webhook handler (never Mollie's UI), then its status is flipped in the
 * database per scenario and restored. Needs: backend with LG_WRAPPED_ENABLED=true on :3001, frontend on :3000.
 * Writes "[SMOKE TEST]" rows; the three test customer accounts are removed at the end.
 */
import 'dotenv/config';
import crypto from 'crypto';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import { createClient } from '@supabase/supabase-js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP = 'http://localhost:3000';
const API = 'http://localhost:3001';
const RUN = Date.now();
const BUYER = `delivered+lg-wrapped-states-${RUN}@resend.dev`;
const RECIPIENT = `delivered+lg-wrapped-states-recipient-${RUN}@resend.dev`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

// ---- fixtures: a location + gift, a paid Wrapped gift, three customer accounts
const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Wrapped States ${RUN}`, slug: `smoke-test-wrapped-states-${RUN}`, category: 'Bar & Café', description_nl: 'Test', description_en: 'Test',
  address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: 'offer', title_nl: '[SMOKE TEST] Diner', title_en: '[SMOKE TEST] Dinner', category: 'eat_drink', price_cents: 6900,
  offer_conditions_nl: 'Voor 2.', offer_conditions_en: 'For 2.', validity_days: 365, status: 'published',
}).select().single();

const accounts = {};
async function mkAccount(key) {
  const email = `wrapped-states-${key}-${RUN}@example.com`;
  const password = `SmokeTest!${RUN}`;
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${key}` } });
  if (error) throw new Error(`auth ${key}: ${error.message}`);
  await supabaseAdmin.from('profiles').insert({ id: data.user.id, name: `[SMOKE TEST] ${key}`, email, locale: 'en' });
  accounts[key] = { id: data.user.id, email, password };
}
await mkAccount('recipient');
await mkAccount('other');
await mkAccount('sender');

const anon = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
async function tokenFor(key) {
  const { data, error } = await anon().auth.signInWithPassword({ email: accounts[key].email, password: accounts[key].password });
  if (error) throw new Error(`sign-in ${key}: ${error.message}`);
  return data.session.access_token;
}
const claim = async (key, secure) => call('POST', `/api/lg/reveal/${secure}/claim`, undefined, { Authorization: `Bearer ${await tokenFor(key)}` });

// one real paid Wrapped gift (Standard story, sender "Alex")
let r = await call('POST', '/api/lg/checkout/intent', { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: BUYER, buyer_name: 'Alex', locale: 'en', delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'wrapped' });
const intentId = r.body.intent_id;
await call('PUT', `/api/lg/checkout/intent/${intentId}/wrapped`, { sender_name: 'Alex', wish_key: 'gw_birthday', vibe_key: 'funny' });
r = await call('POST', `/api/lg/checkout/intent/${intentId}/pay`, { recipient_email_confirm: RECIPIENT }, { 'Idempotency-Key': crypto.randomUUID() });
const { data: prow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', r.body.payment_id).single();
const mollie = await mollieClient.payments.get(prow.mollie_payment_id);
await handleLgGiftWebhook({ paymentRowId: r.body.payment_id, status: 'paid', metadata: mollie.metadata });
const { data: inst } = await supabaseAdmin.from('gift_instances').select('id, secure_token, status, expires_at').eq('payment_id', r.body.payment_id).single();
if (!inst?.secure_token) { console.log('FATAL: no paid Wrapped gift could be created', JSON.stringify(r.body)); process.exit(1); }
const LINK = `${APP}/gifts/reveal/${inst.secure_token}`;
const setInst = async (patch) => { const { error } = await supabaseAdmin.from('gift_instances').update(patch).eq('id', inst.id); if (error) throw new Error(`setInst ${JSON.stringify(patch)}: ${error.message}`); };

const browser = await chromium.launch();
const newCtx = async (locale = 'en') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript((l) => { try { sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg_locale', l); } catch { /* ignore */ } }, locale);
  return ctx;
};
async function signIn(page, key) {
  await page.goto(`${APP}/sign-in`);
  await page.locator('input[type=email], #email').first().fill(accounts[key].email);
  await page.locator('#password').fill(accounts[key].password);
  await page.locator('form button[type=submit]').first().click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 20000 });
}
const body = async (p) => norm(await p.locator('body').innerText());
async function openLink(p, url = LINK) { await p.goto(url, { waitUntil: 'networkidle' }); await p.waitForTimeout(2800); }
// through the landing + story to the Gift Received screen
async function watchStory(p) {
  await p.waitForSelector('[data-testid="wrapped-landing"]', { timeout: 60000 });
  await p.click('[data-testid="wrapped-landing-open"]');
  await p.waitForSelector('[data-testid="wrapped-player"]', { timeout: 30000 });
  await p.click('[data-testid="wrapped-skip"]'); await p.waitForTimeout(1500);
  await p.click('[data-testid="wrapped-finish"]'); await p.waitForTimeout(2000);
}

try {
  console.log('\n-- Invalid link --');
  let ctx = await newCtx();
  let p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 160)));
  await openLink(p, `${APP}/gifts/reveal/${crypto.randomBytes(32).toString('hex')}`);
  let t = await body(p);
  check('an unknown link shows the "we can\'t open this Gift" status screen (not a blank page, not the Wrapped landing)', /can.t open this Gift/i.test(t) && /full Gift link/i.test(t) && /share the link again/i.test(t) && /Help with your Gift/i.test(t) && (await p.locator('[data-testid="wrapped-landing"]').count()) === 0, t.slice(0, 200));
  await p.screenshot({ path: 'wrs-invalid.png' });
  await ctx.close();

  console.log('\n-- A guest opens a live Wrapped link --');
  ctx = await newCtx(); p = await ctx.newPage();
  await openLink(p);
  check('landing is shown, with no Gift details', (await p.locator('[data-testid="wrapped-landing"]').count()) === 1 && !/Dinner/.test(await body(p)));
  t = await body(p);
  check('landing is the mock "For you, <name>" screen with "Open your gift" and the "no account" note', /For you,/i.test(t) && /Sam\./.test(t) && /Open your gift/i.test(t) && /do not need an account/i.test(t), t.slice(0, 200));
  await p.screenshot({ path: 'wrs-landing.png' });
  await watchStory(p);
  t = await body(p);
  check('after the story the Gift Received screen shows the Gift, the redeem block, "Save to My Gifts" and "Replay Wrapped" for a guest', /Dinner/.test(t) && /Redeem with QR or code/i.test(t) && /Save to My Gifts/i.test(t) && /Replay Wrapped/i.test(t), t.slice(0, 300));
  await p.screenshot({ path: 'wrs-received.png' });
  await p.click('[data-testid="reveal-save-to-my-gifts"]');
  await p.waitForURL(/\/sign-in/, { timeout: 15000 });
  await p.waitForTimeout(800);
  check('"Save to My Gifts" leads to the "Save your Gift." sign-in screen (carrying the way back to this Gift)', (await p.locator('[data-testid="signin-save-gift"]').count()) === 1 && /next=%2Fgifts%2Freveal%2F/.test(p.url()), p.url());
  await p.screenshot({ path: 'wrs-save.png' });
  await ctx.close();

  console.log('\n-- Used (redeemed) --');
  await setInst({ status: 'redeemed' });
  ctx = await newCtx(); p = await ctx.newPage();
  await openLink(p);
  t = await body(p);
  check('shows the "This Gift has already been used." status screen with the Wrapped replay action', /already been used/i.test(t) && /still watch the Wrapped story/i.test(t) && /Replay Wrapped/.test(t), t.slice(0, 200));
  check('no way to redeem or open the Wrapped landing again', (await p.locator('[data-testid="wrapped-landing"]').count()) === 0 && !/Show to staff|Redeem now|Use this Gift/i.test(t));
  check('the story can still be replayed', (await p.locator('[data-testid="wrapped-replay-dead"]').count()) === 1);
  await p.screenshot({ path: 'wrs-used.png' });
  await p.click('[data-testid="wrapped-replay-dead"]');
  await p.waitForSelector('[data-testid="wrapped-player"]', { timeout: 20000 });
  await p.click('[data-testid="wrapped-skip"]'); await p.waitForTimeout(1500);
  await p.click('[data-testid="wrapped-finish"]'); await p.waitForTimeout(1500);
  check('after the replay it is back on the "used" screen (still nothing to redeem)', /already been used/i.test(await body(p)) && (await p.locator('[data-testid="wrapped-player"]').count()) === 0);
  await ctx.close();

  console.log('\n-- Expired --');
  await setInst({ status: 'expired', expires_at: new Date(Date.now() - 3 * 86400000).toISOString() });
  ctx = await newCtx(); p = await ctx.newPage();
  await openLink(p);
  t = await body(p);
  check('shows the Expired status screen: "has expired", the validity date, "Redeeming is no longer available", help action', /has expired/i.test(t) && /validity date \(/i.test(t) && /Redeeming is no longer available/i.test(t) && /View help and conditions/i.test(t), t.slice(0, 200));
  check('the story can still be replayed', (await p.locator('[data-testid="wrapped-replay-dead"]').count()) === 1);
  await p.screenshot({ path: 'wrs-expired.png' });
  await ctx.close();

  console.log('\n-- Refunded / cancelled --');
  for (const [status, re] of [['refunded', /Gift refunded/i], ['cancelled', /Gift cancelled/i]]) {
    await setInst({ status, refunded_at: status === 'refunded' ? new Date().toISOString() : null });
    ctx = await newCtx(); p = await ctx.newPage();
    await openLink(p);
    t = await body(p);
    check(`${status}: dead screen, "no longer available", nothing to redeem`, re.test(t) && /no longer available/i.test(t) && (await p.locator('[data-testid="wrapped-landing"]').count()) === 0, t.slice(0, 200));
    await p.screenshot({ path: `wrs-${status}.png` });
    await ctx.close();
  }

  console.log('\n-- The same dead screens in Dutch --');
  // the page speaks the language the gift was bought in (payment locale), not the viewer's app language
  await supabaseAdmin.from('payments').update({ locale: 'nl' }).eq('id', r.body.payment_id);
  await setInst({ status: 'redeemed', refunded_at: null });
  ctx = await newCtx('nl'); p = await ctx.newPage();
  await openLink(p);
  t = await body(p);
  check('used (Dutch): heading and no English leftovers', /gebruikt/i.test(t) && !/already been used/i.test(t), t.slice(0, 200));
  await p.screenshot({ path: 'wrs-used-nl.png' });
  await openLink(p, `${APP}/gifts/reveal/${crypto.randomBytes(32).toString('hex')}`);
  t = await body(p);
  check('invalid (Dutch): "Dit cadeau kunnen we niet openen"', /kunnen we niet openen/i.test(t), t.slice(0, 200));
  await ctx.close();

  await supabaseAdmin.from('payments').update({ locale: 'en' }).eq('id', r.body.payment_id);
  console.log('\n-- Ownership and cross-account claim blocking --');
  await setInst({ status: 'delivered', refunded_at: null, expires_at: inst.expires_at, buyer_profile_id: accounts.sender.id, recipient_profile_id: null });
  let c = await claim('sender', inst.secure_token);
  check('the sender cannot claim their own gift (403)', c.status === 403, JSON.stringify(c));
  c = await claim('recipient', inst.secure_token);
  check('the recipient can claim it (200)', c.status === 200, JSON.stringify(c));
  c = await claim('recipient', inst.secure_token);
  check('claiming again with the same account is harmless (200)', c.status === 200, JSON.stringify(c));
  c = await claim('other', inst.secure_token);
  check('another account is blocked once it is linked (409)', c.status === 409, JSON.stringify(c));
  const { data: linked } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', inst.id).single();
  check('the gift stays linked to the first account', linked.recipient_profile_id === accounts.recipient.id);

  console.log('\n-- In the browser: another account opens the already-linked Wrapped gift --');
  ctx = await newCtx(); p = await ctx.newPage();
  await signIn(p, 'other');
  await openLink(p);
  t = await body(p);
  check('it gets the protective "already saved / linked to another account" status screen', /already saved/i.test(t) && /linked to another account/i.test(t) && /nothing is moved/i.test(t) && /Help with this Gift/i.test(t), t.slice(0, 300));
  check('the Gift itself is NOT shown: no title, no QR image, no Wrapped landing, no story', !/Dinner/.test(t) && (await p.locator('img[src^="data:image"]').count()) === 0 && (await p.locator('[data-testid="wrapped-landing"]').count()) === 0 && (await p.locator('[data-testid="wrapped-player"]').count()) === 0);
  await p.screenshot({ path: 'wrs-linked.png' });
  await ctx.close();

  console.log('\n-- The new recipient screens in Dutch (the page speaks the language the Gift was bought in) --');
  await supabaseAdmin.from('payments').update({ locale: 'nl' }).eq('id', r.body.payment_id);
  ctx = await newCtx('nl'); p = await ctx.newPage();
  await signIn(p, 'other');
  await openLink(p);
  t = await body(p);
  check('linked (Dutch): "Dit cadeau is al bewaard." / "gekoppeld aan een ander account" / "niets verplaatst"', /Dit cadeau is al bewaard/i.test(t) && /gekoppeld aan een ander account/i.test(t) && /niets verplaatst/i.test(t) && !/already saved/i.test(t), t.slice(0, 300));
  await p.screenshot({ path: 'wrs-linked-nl.png' });
  await ctx.close();
  ctx = await newCtx('nl'); p = await ctx.newPage();
  await openLink(p);
  t = await body(p);
  check('landing (Dutch): "Voor jou," + "Open je cadeau" + "geen account nodig"', /Voor jou,/i.test(t) && /Open je cadeau/i.test(t) && /geen account nodig/i.test(t) && !/For you/i.test(t), t.slice(0, 300));
  await p.screenshot({ path: 'wrs-landing-nl.png' });
  await watchStory(p);
  t = await body(p);
  check('Gift Received (Dutch): "Inwisselen met QR of code", "Bewaar in Mijn Gifts" and the "VOOR SAM" pill', /Inwisselen met QR of code/i.test(t) && /Bewaar in Mijn Gifts/i.test(t) && /VOOR SAM/i.test(t), t.slice(0, 300));
  await p.screenshot({ path: 'wrs-received-nl.png' });
  await ctx.close();
  await supabaseAdmin.from('payments').update({ locale: 'en' }).eq('id', r.body.payment_id);

  console.log('\n-- In the browser: the rightful recipient (signed in) --');
  ctx = await newCtx(); p = await ctx.newPage();
  await signIn(p, 'recipient');
  await openLink(p);
  await watchStory(p);
  t = await body(p);
  check('sees the Gift Received screen with the Gift, the redeem QR, and no "already saved elsewhere" status screen', /Dinner/.test(t) && /Redeem with QR or code/i.test(t) && (await p.locator('img[src^="data:image"]').count()) >= 1 && !/already saved/i.test(t), t.slice(0, 300));
  check('a signed-in recipient is not asked to save it (auto-saved)', !/Save to My Gifts/i.test(t) || /Saved to My Gifts/i.test(t));
  await ctx.close();

  console.log('\n-- In the browser: the sender opens their own link --');
  await setInst({ recipient_profile_id: null });
  ctx = await newCtx(); p = await ctx.newPage();
  await signIn(p, 'sender');
  await openLink(p);
  await watchStory(p);
  t = await body(p);
  check('no crash, no false "saved to your account" claim; the gift is still not linked to the sender as recipient', !/saved to your account/i.test(t) && (await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', inst.id).single()).data.recipient_profile_id === null, t.slice(0, 300));
  await ctx.close();
} catch (e) {
  fail++;
  console.log('  ERROR', String(e.message).split('\n').slice(0, 5).join(' | '));
} finally {
  await browser.close();
  try { await setInst({ recipient_profile_id: null, buyer_profile_id: null }); } catch { /* best effort */ }
  for (const a of Object.values(accounts)) {
    await supabaseAdmin.from('profiles').delete().eq('id', a.id).then(() => {}, () => {});
    await supabaseAdmin.auth.admin.deleteUser(a.id).catch(() => {});
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
