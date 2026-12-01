// #11 Business Redemption Confirmation (1 Dec 2026): success only after a confirmed redemption, for a QR scan and a typed code, partial
// and full; one deduction for repeated taps, lost responses and in-flight retries; clear failures with a safe "Try again".
// The API is mocked in the browser with a small stateful redeem server that honours Idempotency-Key and expected_balance_cents like
// the real one (BACKEND/__tests__/redeem.duplicateProtection.test.js covers the real server). Nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-business-redeem-1dec.mjs   (ENGINE=webkit works too, see scripts/lib/deviceEnv.mjs)
import { mkdirSync } from 'node:fs';
import { engine, ENGINE } from './lib/deviceEnv.mjs';
import { fakeQrCameraScript, fakeQrCameraOptions } from './lib/fakeQrCamera.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/business-redeem-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const VALUE_TOKEN = 'aB3_kZ9-qW1xY7mN0pL4rT8vC2sD6fG5hJ1eK0uI3oQ';
const OFFER_CODE = 'H4KM9TQZ';
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };

const browser = await engine.launch({ headless: process.env.HEADLESS !== '0' });

/**
 * behaviour: per-POST overrides, in order. 'abort-after-commit' = commit, then drop the response (a lost answer);
 * 'in-progress' = 409 request_in_progress without committing; { status, body } = a fixed answer; 'slow' = commit after 1.5 s.
 */
async function open({ locale = 'nl', camera = null, mode = 'full', width = 390, behaviour = [], gifts: giftsIn } = {}) {
  const gifts = giftsIn ?? {
    [VALUE_TOKEN]: { gift_id_public: 'LG-VAL0001', type: 'value', status: 'delivered', balance_cents: 5000, value_cents: 5000, gift_title: 'Cadeautegoed Bistro Noor', refund: false },
    [OFFER_CODE]: { gift_id_public: 'LG-OFF0001', type: 'offer', status: 'delivered', balance_cents: null, gift_title: 'Diner voor 2', refund: false },
  };
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  if (camera) await ctx.addInitScript(fakeQrCameraScript, fakeQrCameraOptions(camera, { fraction: 0.3 }));
  else await ctx.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('denied', 'NotAllowedError'); }; });
  await ctx.addInitScript(({ s, l, m }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (m === 'full') localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    if (m === 'pin') localStorage.setItem('lg-redeem-pin-session', JSON.stringify({ state: { token: 'pin-jwt', locationId: 'loc-1', expiresAt: Date.now() + 3600e3 }, version: 0 }));
  }, { s: SESSION, l: locale, m: mode });
  const posts = []; const keys = new Map(); const queue = [...behaviour];
  const commit = (body) => {
    const g = gifts[body.gift_id_public];
    if (!g) return { status: 404, body: { error: 'Gift not found' } };
    if (g.refund) return { status: 409, body: { error: 'Redemption rejected', reason: 'refund_locked' } };
    if (g.status === 'redeemed') return { status: 409, body: { error: 'Redemption rejected', reason: 'already_redeemed' } };
    if (g.type === 'offer') { g.status = 'redeemed'; return { status: 200, body: { result: 'success', status: 'redeemed', balance_cents: null, redeemed_cents: null } }; }
    if (Number.isInteger(body.expected_balance_cents) && body.expected_balance_cents !== g.balance_cents) return { status: 409, body: { error: 'Redemption rejected', reason: 'balance_changed' } };
    if (!(body.amount_cents > 0 && body.amount_cents <= g.balance_cents)) return { status: 409, body: { error: 'Redemption rejected', reason: 'over_balance' } };
    g.balance_cents -= body.amount_cents; g.status = g.balance_cents > 0 ? 'partially_redeemed' : 'redeemed';
    return { status: 200, body: { result: 'success', status: g.status, balance_cents: g.balance_cents, redeemed_cents: body.amount_cents } };
  };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && mode === 'full' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/business/me') return mode === 'full' ? json({ ...BIZ, locale }) : json({ error: 'unauthorized' }, 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    const c = p.match(/\/lg\/scan\/check-gift\/(.+)$/);
    if (c) {
      const g = gifts[decodeURIComponent(c[1])];
      if (!g) return json({ error: 'Gift not found' }, 404);
      const terminal = g.status === 'redeemed';
      return json({ ...g, live_eligibility: g.refund ? 'refund_locked' : terminal ? 'terminal' : 'redeemable', redeemable_here: true, location_name: 'Bistro Noor' });
    }
    if (p.endsWith('/lg/scan/redeem') && req.method() === 'POST') {
      const body = req.postDataJSON(); const key = req.headers()['idempotency-key'];
      posts.push({ body, key, auth: req.headers().authorization || null, at: Date.now() });
      if (keys.has(key)) { const saved = keys.get(key); return saved === 'processing' ? json({ error: 'request_in_progress' }, 409) : json(saved.body, saved.status); }
      const step = queue.shift();
      if (step === 'in-progress') return json({ error: 'request_in_progress' }, 409);
      if (step && typeof step === 'object') return json(step.body, step.status);
      keys.set(key, 'processing');
      if (step === 'slow') await new Promise((r) => setTimeout(r, 1500));
      const out = commit(body); keys.set(key, out);
      if (step === 'abort-after-commit') return route.abort('connectionreset');
      return json(out.body, out.status);
    }
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => { if (!/play\(\) request was interrupted/.test(e.message)) errs.push(e.message); });
  return { ctx, page, posts, gifts, errs };
}

async function manualCheck(page, code) {
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'domcontentloaded' });
  await page.locator('#code').fill(code);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL('**/business/redeem/verified', { timeout: 20000 });
}
const successText = async (page) => (await page.getByTestId('redeem-success').innerText().catch(() => '')).replace(/\s+/g, ' ');

// 1. QR scan, Value, partial: scanning shows the confirm screen (never success); confirming shows the confirmation.
{
  const { ctx, page, posts, gifts, errs } = await open({ camera: `https://local-gifts.vercel.app/gifts/redeem/${VALUE_TOKEN}` });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  ok(page.url().endsWith('/verified'), `QR: scan opens the confirm screen (${page.url()})`);
  ok(await page.getByTestId('redeem-success').count() === 0 && posts.length === 0, 'QR: scanning alone shows no success and redeems nothing');
  await page.locator('#amount').fill('20');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  const text = await successText(page);
  ok(/Cadeau succesvol verzilverd/.test(text), `QR partial: NL title (${text})`);
  ok(/Cadeautegoed Bistro Noor/.test(text), 'QR partial: Gift name');
  ok(/Verzilverd bedrag/.test(text) && (await page.getByTestId('redeem-success-amount').innerText()) === '€20.00', 'QR partial: redeemed amount €20.00');
  ok(/Resterend saldo/.test(text) && (await page.getByTestId('redeem-success-balance').innerText()) === '€30.00', 'QR partial: remaining balance €30.00');
  ok(posts.length === 1 && posts[0].body.expected_balance_cents === 5000 && posts[0].body.amount_cents === 2000 && !!posts[0].key, `QR partial: one POST with key + expected balance (${JSON.stringify(posts[0]?.body)})`);
  ok(gifts[VALUE_TOKEN].balance_cents === 3000, 'QR partial: deducted once');
  await page.waitForTimeout(1000); // the checkmark springs in from 40 % scale
  const box = await page.locator('[data-testid=redeem-success] > div').first().boundingBox();
  ok(box && box.width >= 100, `QR partial: large checkmark (${box?.width}px)`);
  await page.screenshot({ path: `${SHOTS}/1-qr-partial-nl.png` });
  ok((await page.getByTestId('redeem-done').innerText()) === 'Gereed', 'QR partial: "Gereed" button');
  await page.getByTestId('redeem-done').click();
  await page.waitForURL(/\/business\/redeem$/, { timeout: 10000 }).catch(() => {});
  ok(/\/business\/redeem$/.test(page.url()), `QR partial: Gereed returns to the scanner (${page.url()})`);
  ok(errs.length === 0, `QR partial: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// 2. Valid following partial: the second redemption sends the new balance and works (new key).
{
  const { ctx, page, posts, gifts } = await open({});
  gifts[VALUE_TOKEN].balance_cents = 3000; gifts[VALUE_TOKEN].status = 'partially_redeemed';
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('10');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok((await page.getByTestId('redeem-success-balance').innerText().catch(() => '')) === '€20.00', 'following partial: remaining €20.00');
  ok(posts[0]?.body.expected_balance_cents === 3000, 'following partial: sent the current balance');
  ok((await page.getByTestId('redeem-done').innerText()) === 'Gereed', 'Done button is "Gereed" in NL');
  await ctx.close();
}

// 3. Manual code, Value, full balance, English: no remaining-balance row, fully used.
{
  const { ctx, page, gifts } = await open({ locale: 'en' });
  await manualCheck(page, VALUE_TOKEN);
  await page.getByRole('button', { name: /Use full balance/ }).click();
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  const text = await successText(page);
  ok(/Gift successfully redeemed/.test(text), `manual full EN: title (${text})`);
  ok((await page.getByTestId('redeem-success-amount').innerText().catch(() => '')) === '€50.00', 'manual full EN: redeemed €50.00');
  ok(await page.getByTestId('redeem-success-balance').count() === 0, 'manual full EN: no remaining balance row');
  ok((await page.getByTestId('redeem-done').innerText()) === 'Done', 'manual full EN: Done');
  ok(gifts[VALUE_TOKEN].status === 'redeemed', 'manual full EN: fully redeemed');
  await page.screenshot({ path: `${SHOTS}/3-manual-full-en.png` });
  await ctx.close();
}

// 4. Manual code, Offer, Redeem PIN session: no amount rows, check carries the PIN token.
{
  const { ctx, page, posts } = await open({ mode: 'pin' });
  await manualCheck(page, OFFER_CODE);
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  const text = await successText(page);
  ok(/Cadeau succesvol verzilverd/.test(text) && /Diner voor 2/.test(text), `offer PIN: success with Gift name (${text})`);
  ok(await page.getByTestId('redeem-success-amount').count() === 0 && await page.getByTestId('redeem-success-balance').count() === 0, 'offer PIN: no amount / balance rows');
  ok(posts[0]?.auth === 'Bearer pin-jwt' && posts[0]?.body.expected_balance_cents === undefined, 'offer PIN: PIN token, no balance field');
  await ctx.close();
}

// 5. Duplicate taps while processing: one request, the button is disabled.
{
  const { ctx, page, posts, gifts } = await open({ behaviour: ['slow'] });
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('5');
  await page.getByTestId('redeem-confirm').evaluate((b) => { b.click(); b.click(); b.click(); });
  await page.waitForTimeout(300);
  ok(await page.getByTestId('redeem-confirm').isDisabled().catch(() => true), 'duplicate tap: confirm disabled while processing');
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok(posts.length === 1, `duplicate tap: one request (${posts.length})`);
  ok(gifts[VALUE_TOKEN].balance_cents === 4500, 'duplicate tap: deducted once');
  await ctx.close();
}

// 6. Lost response after the server committed: clear error, "Probeer opnieuw" resends the SAME key, the replay shows success, one deduction.
{
  const { ctx, page, posts, gifts } = await open({ behaviour: ['abort-after-commit'] });
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('20');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-transient-error').waitFor({ timeout: 15000 }).catch(() => {});
  const err = await page.getByTestId('redeem-transient-error').innerText().catch(() => '');
  ok(/Verzilvering mislukt/.test(err), `lost answer: "Verzilvering mislukt" (${err.replace(/\n/g, ' / ')})`);
  ok(await page.getByTestId('redeem-success').count() === 0, 'lost answer: no success shown without a confirmation');
  ok((await page.getByTestId('redeem-confirm').innerText()) === 'Probeer opnieuw', 'lost answer: button reads "Probeer opnieuw"');
  ok(await page.locator('#amount').isDisabled(), 'lost answer: amount locked, the retry is the same redemption');
  await page.screenshot({ path: `${SHOTS}/6-lost-answer.png` });
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok(posts.length === 2 && posts[0].key === posts[1].key, 'retry: same Idempotency-Key');
  ok((await page.getByTestId('redeem-success-balance').innerText().catch(() => '')) === '€30.00', 'retry: replayed success, €30.00 left');
  ok(gifts[VALUE_TOKEN].balance_cents === 3000, 'retry: deducted once');
  await ctx.close();
}

// 7. The first request is still in progress: the screen waits and asks again with the same key.
{
  const { ctx, page, posts } = await open({ behaviour: ['in-progress'] });
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('7');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok(await page.getByTestId('redeem-success').count() === 1 && posts.length === 2 && posts[0].key === posts[1].key, `in progress: waited, same key, success (${posts.length})`);
  await ctx.close();
}

// 8. Already processed (another device changed the balance): clear message, Try again re-checks, then a valid redemption works.
{
  const { ctx, page, posts, gifts } = await open({});
  await manualCheck(page, VALUE_TOKEN);
  gifts[VALUE_TOKEN].balance_cents = 2500; gifts[VALUE_TOKEN].status = 'partially_redeemed'; // a second device redeemed meanwhile
  await page.locator('#amount').fill('20');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-failed').waitFor({ timeout: 15000 }).catch(() => {});
  const text = (await page.getByTestId('redeem-failed').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(/Deze verzilvering is al verwerkt/.test(text), `already processed: NL message (${text})`);
  ok(gifts[VALUE_TOKEN].balance_cents === 2500, 'already processed: nothing deducted');
  await page.screenshot({ path: `${SHOTS}/8-already-processed.png` });
  await page.getByTestId('redeem-failed-retry').click();
  await page.waitForURL('**/business/redeem/verified', { timeout: 10000 }).catch(() => {});
  ok(/€25\.00/.test(await page.locator('body').innerText()), 'Probeer opnieuw: fresh check shows the current balance €25.00');
  await page.locator('#amount').fill('5');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok((await page.getByTestId('redeem-success-balance').innerText().catch(() => '')) === '€20.00', 'after re-check: valid partial works, €20.00 left');
  ok(posts.length === 2 && posts[0].key !== posts[1].key, 'after re-check: a new attempt has a new key');
  await ctx.close();
}

// 9. Definite failure (refund lock between check and confirm), English: "Redemption failed" + the reason, Try again available.
{
  const { ctx, page, gifts } = await open({ locale: 'en' });
  await manualCheck(page, OFFER_CODE);
  gifts[OFFER_CODE].refund = true;
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-failed').waitFor({ timeout: 15000 }).catch(() => {});
  const text = (await page.getByTestId('redeem-failed').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(/Redemption failed/.test(text) && /blocked because of a refund/.test(text), `failure EN: title + reason (${text})`);
  ok((await page.getByTestId('redeem-failed-retry').innerText()) === 'Try again', 'failure EN: Try again');
  await ctx.close();
}

// 10. Network failure without commit, then a working retry (same key, one deduction).
{
  const { ctx, page, posts, gifts } = await open({ behaviour: [{ status: 503, body: { error: 'unavailable' } }] });
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('12');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-transient-error').waitFor({ timeout: 15000 }).catch(() => {});
  ok(gifts[VALUE_TOKEN].balance_cents === 5000, 'server error: nothing deducted');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  ok(posts.length === 2 && posts[0].key === posts[1].key && gifts[VALUE_TOKEN].balance_cents === 3800, 'server error retry: same key, deducted once');
  await ctx.close();
}

// 11. Layout: 320 px phone and desktop.
for (const width of [320, 1280]) {
  const { ctx, page } = await open({ width });
  await manualCheck(page, VALUE_TOKEN);
  await page.locator('#amount').fill('20');
  await page.getByTestId('redeem-confirm').click();
  await page.getByTestId('redeem-success').waitFor({ timeout: 15000 }).catch(() => {});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(overflow <= 0, `${width}px: no horizontal overflow (${overflow})`);
  const done = await page.getByTestId('redeem-done').boundingBox();
  ok(done && done.height >= 44, `${width}px: Gereed is a full tap target (${done?.height})`);
  await page.screenshot({ path: `${SHOTS}/11-success-${width}.png` });
  await ctx.close();
}

// 12. "Can't redeem" notices on the confirm screen speak the staff's language (Dutch UI = Dutch notices, buttons included).
{
  const extra = {
    DONE0001: { gift_id_public: 'LG-DONE0001', type: 'value', status: 'redeemed', balance_cents: 0, value_cents: 5000, gift_title: 'Cadeautegoed', refund: false },
    LOCK0001: { gift_id_public: 'LG-LOCK0001', type: 'offer', status: 'delivered', balance_cents: null, gift_title: 'Diner voor 2', refund: true },
  };
  const expect = {
    nl: { DONE0001: [/Al verzilverd/, /Bewijs tonen/, /Ander Cadeau scannen/], LOCK0001: [/geblokkeerd vanwege een terugbetaling/, /Ander Cadeau scannen/], NOPE0001: [/Cadeau niet gevonden/, /Probeer opnieuw/, /Andere code invoeren/] },
    en: { DONE0001: [/Already redeemed/, /Show receipt/], LOCK0001: [/blocked because of a refund/], NOPE0001: [/Gift not found/, /Enter another code/] },
  };
  const english = /Already redeemed|Show receipt|Scan another Gift|blocked because of a refund|Gift not found|Try again|Enter another code/;
  for (const locale of ['nl', 'en']) {
    for (const code of Object.keys(expect[locale])) {
      const { ctx, page } = await open({ locale, gifts: { ...extra } });
      await manualCheck(page, code);
      const box = page.getByTestId('redeem-negative');
      await box.waitFor({ timeout: 10000 }).catch(() => {});
      const text = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
      ok(expect[locale][code].every((re) => re.test(text)), `${locale} notice ${code}: ${text}`);
      if (locale === 'nl') ok(!english.test(text), `nl notice ${code}: no English left (${text})`);
      if (locale === 'nl' && code === 'DONE0001') await page.screenshot({ path: `${SHOTS}/12-notice-nl.png` });
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n[${ENGINE}] ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
