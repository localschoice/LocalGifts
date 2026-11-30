// Additional task #3 (30 Nov 2026, "Redemption Confirmation"): while the customer's QR / code screen is open, staff redeem the Gift
// (here: the stub flips the redemption-status answer) and the phone shows the full-screen success state (large green checkmark, "Gift
// verzilverd!" / "Gift redeemed!", the business, amount used, remaining balance), then the updated Gift journey.
// Covers: owner Use screen (unredeemed -> partly redeemed), owner Gift page (partly -> fully redeemed), Gift link voucher view (guest,
// Surprise, no amounts), auto-continue, hidden tab pauses polling, the sender's view and the shared Reveal never poll, reduced motion,
// aria-live announcement, light + dark, 320 / 390 / 1280 px, NL + EN.
// Production build on :3100 (APP env to override); backend stub on :3001; a local, unsigned customer session; every other host aborted.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/redeem-confirm-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const now = '2026-11-30T10:00:00Z';
const FUTURE = '2028-10-31T12:00:00Z';
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const LOC = { id: 'loc-1', slug: 'x', name: 'Café Flow', city: { name: 'Haarlem' }, availability_state: 'live' };
const voucher = (status, remaining, extra = {}) => ({ type: 'value', theme: 'yellow', status, status_reason: null, business_name: 'Café Flow', city: 'Haarlem', image_url: null,
  title_nl: 'Cadeautegoed', title_en: 'Gift credit', original_cents: 5000, remaining_cents: remaining, reference_value_cents: null, issued_at: now, expires_at: FUTURE,
  gift_id: 'LG-AAAA0001', gift_code: status === 'REDEEMED' ? null : 'ABCD-EFGH', qr_data_url: status === 'REDEEMED' ? null : QR, terms_path: '/gift-terms/t-1', has_terms_snapshot: true, legacy: false, inclusions: [], ...extra });
const USE1 = { redeemed_at: '2026-11-30T10:05:00Z', amount_cents: 2000, balance_after_cents: 3000 };
const USE2 = { redeemed_at: '2026-11-30T10:20:00Z', amount_cents: 3000, balance_after_cents: 0 };

// Per-context mutable state: what "the server" says right now.
let S;
function resetState() {
  S = { owner: 0, token: 0, calls: { owner: 0, token: 0, sender: 0, share: 0 } };
}
resetState();
const ownerStage = () => [
  { status: 'delivered', balance_cents: 5000, redemptions: [] },
  { status: 'partially_redeemed', balance_cents: 3000, redemptions: [USE1] },
  { status: 'redeemed', balance_cents: 0, redemptions: [USE1, USE2] },
][S.owner];
function ownerDetail() {
  const st = ownerStage();
  const vs = st.status === 'redeemed' ? 'REDEEMED' : st.status === 'partially_redeemed' ? 'PARTIALLY_REDEEMED' : 'ACTIVE';
  return { id: 'v-1', type: 'value', value_cents: 5000, price_paid_cents: 5000, created_at: now, updated_at: now, expires_at: FUTURE, is_gift: true, role: 'received',
    delivered_at: now, revealed_at: now, gift: { id: 'gift-1', title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC,
    ...st, latest_redemption: st.redemptions.at(-1) ?? null, qr_code_base64: st.status === 'redeemed' ? null : QR, gift_id_public: null,
    voucher: voucher(vs, st.balance_cents), delivery_orders: [] };
}
const statusOf = (st, type) => ({ status: st.status, type, value_cents: type === 'offer' ? null : 5000, balance_cents: type === 'offer' ? null : st.balance_cents,
  redemption_count: st.redemptions.length, last_redemption: st.redemptions.at(-1) ?? null, redemptions: st.redemptions });

const OFFER_TEASER = (status) => ({ status, card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Hoi', video_message_url: null, occasion: null, opened: true, locale: null, redeemed_at: status === 'redeemed' ? '2026-11-30T11:00:00Z' : null, location: LOC });
const offerFull = (status) => ({ ...OFFER_TEASER(status), type: 'offer', gift: { title_nl: 'Lunch voor 2', title_en: 'Lunch for 2', description_nl: 'Lunch', description_en: 'Lunch' }, location: LOC,
  value_cents: 4500, balance_cents: status === 'redeemed' ? 0 : 4500, expires_at: FUTURE, delivered_at: now, gift_id_public: null, gift_code: 'WXYZ-1234', qr_code_base64: QR, sender_view: false,
  voucher: { type: 'offer', theme: 'green', status: status === 'redeemed' ? 'REDEEMED' : 'ACTIVE', business_name: 'Café Flow', city: 'Haarlem', title_nl: 'Lunch voor 2', title_en: 'Lunch for 2', image_url: null, expires_at: FUTURE, gift_id: 'LG-T2', gift_code: 'WXYZ-1234', qr_data_url: QR, inclusions: [] } });
const tokenStatus = () => (S.token ? 'redeemed' : 'delivered');

const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/api/lg/me/gifts/v-1/redemption-status') { S.calls.owner += 1; return send(200, statusOf(ownerStage(), 'value')); }
  if (p === '/api/lg/me/gifts/v-1') return send(200, ownerDetail());
  if (p === '/api/lg/reveal/tokoffer/redemption-status') {
    S.calls.token += 1;
    return send(200, statusOf(S.token ? { status: 'redeemed', balance_cents: null, redemptions: [{ redeemed_at: '2026-11-30T11:00:00Z', amount_cents: null, balance_after_cents: null }] } : { status: 'delivered', balance_cents: null, redemptions: [] }, 'offer'));
  }
  if (p === '/api/lg/reveal/tokoffer/teaser') return send(200, OFFER_TEASER(tokenStatus()));
  if (p === '/api/lg/reveal/tokoffer') return send(200, offerFull(tokenStatus()));
  if (p === '/api/lg/reveal/toksender/redemption-status') { S.calls.sender += 1; return send(403, { code: 'not_holder' }); }
  if (p === '/api/lg/reveal/toksender/teaser') return send(200, OFFER_TEASER('delivered'));
  if (p === '/api/lg/reveal/toksender') return send(200, { ...offerFull('delivered'), sender_view: true, qr_code_base64: null, gift_code: null, voucher: { ...offerFull('delivered').voucher, gift_code: null, qr_data_url: null } });
  if (/redemption-status/.test(p)) { S.calls.share += 1; return send(404, {}); }
  if (p.startsWith('/api/lg/reveal-share/')) return send(200, { ...OFFER_TEASER('delivered'), type: 'offer', gift: { title_nl: 'Lunch voor 2', title_en: 'Lunch for 2' }, location: LOC, voucher: { ...offerFull('delivered').voucher, gift_code: null, qr_data_url: null } });
  if (p === '/api/lg/reveal/tokoffer/claim' || p.endsWith('/claim')) return send(200, { ok: true });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/me' || p === '/api/lg/me/profile') return send(200, { id: 'cust-1', email: 'qa@example.invalid', first_name: 'QA', onboarding_completed_at: now });
  if (p === '/api/lg/website-phase') return send(200, { phase: 'LAUNCHED' });
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  if (p === '/api/lg/occasions') return send(200, { occasions: [] });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'cust-1', exp, role: 'authenticated', email: 'qa@example.invalid' })}.sig`;
const SESSION = JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'cust-1', email: 'qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } });

const L = {
  nl: { title: 'Gift verzilverd!', place: 'Bij Café Flow', used20: '€20 gebruikt', bal30: '€30', full: 'Deze Gift is volledig gebruikt.', offer: 'Je Verrassing is verzilverd.', partial: 'Deels gebruikt', usedSt: 'Gebruikt', toMyGift: 'Naar mijn Gift', done: 'Klaar', journeyPartial: 'Deels gebruikt', announce: 'Gift verzilverd. €20 gebruikt. Resterend saldo €30.' },
  en: { title: 'Gift redeemed!', place: 'At Café Flow', used20: '€20 used', bal30: '€30', full: 'This Gift has been fully used.', offer: 'Your Surprise has been redeemed.', partial: 'Partially used', usedSt: 'Used', toMyGift: 'To my Gift', done: 'Done', journeyPartial: 'Partially used', announce: 'Gift redeemed. €20 used. Remaining balance €30.' },
};
const norm = (s) => (s ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
// formatEuro may render "€ 20,00" or "€20,00": compare without spaces around the euro sign.
const money = (s) => norm(s).replace(/€\s*/g, '€');

const RUNS = (process.env.RUNS || '390:nl:light,1280:en:dark,320:nl:dark:reduce,430:en:light').split(',').map((r) => { const [w, l, th, rm] = r.split(':'); return { width: Number(w), locale: l, theme: th, reduce: rm === 'reduce' }; });
const browser = await engine.launch();
for (const { width, locale, theme, reduce } of RUNS) {
  const T = L[locale]; const tag = `${width}px ${locale} ${theme}${reduce ? ' reduced-motion' : ''}`;
  resetState();
  const ctx = await browser.newContext({ ...ctxOptions(width, 860), reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(({ l, s, th }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', s); }, { l: locale, s: SESSION, th: theme });
  await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const overlay = page.locator('[data-testid=redeem-confirm]');
  const go = async (path, wait) => { await page.goto(APP + path, { waitUntil: 'networkidle' }); await page.locator(wait).first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(400); };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // ─── 1. Owner Use screen: unredeemed -> partly redeemed ───
  await go('/my-gifts/v-1/use', '[data-testid=use-qr-card]');
  ok(await page.locator('[data-testid=use-qr-card]').count() === 1, `${tag} use: QR screen open`);
  await page.waitForTimeout(5000);
  ok(S.calls.owner >= 2, `${tag} use: status polled every few seconds while open (got ${S.calls.owner})`);
  ok(await overlay.count() === 0, `${tag} use: no success screen before a redemption`);

  // hidden tab pauses polling
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(600);
  const before = S.calls.owner;
  await page.waitForTimeout(9000);
  ok(S.calls.owner === before, `${tag} use: polling paused while the tab is hidden (${S.calls.owner - before} calls)`);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });

  S.owner = 1; // staff redeem €20
  await overlay.waitFor({ timeout: 12000 }).catch(() => {});
  ok(await overlay.count() === 1 && await overlay.getAttribute('data-phase') === 'success', `${tag} use: success screen after the redemption`);
  ok(norm(await page.locator('#redeem-confirm-title').innerText().catch(() => '')) === T.title, `${tag} use: title "${T.title}"`);
  ok(norm(await page.locator('[data-testid=redeem-confirm-place]').innerText().catch(() => '')) === T.place, `${tag} use: business "${T.place}"`);
  ok(money(await page.locator('[data-testid=redeem-confirm-used]').innerText().catch(() => '')) === money(T.used20), `${tag} use: amount used "${T.used20}"`);
  ok(money(await page.locator('[data-testid=redeem-confirm-balance]').innerText().catch(() => '')) === money(T.bal30), `${tag} use: remaining "${T.bal30}"`);
  ok(money(await page.locator('[data-testid=redeem-confirm-announce]').innerText().catch(() => '')) === money(T.announce), `${tag} use: aria alert announces the redemption`);
  ok(await page.locator('[data-testid=redeem-confirm-announce]').getAttribute('role') === 'alert', `${tag} use: announcement is a live region`);
  const check = page.locator('[data-testid=redeem-confirm-check]');
  const cs = await check.evaluate((el) => { const s = getComputedStyle(el); return { bg: s.backgroundColor, w: el.offsetWidth, anim: s.animationName }; /* layout width: the pop-in scale animation can still be running */ }).catch(() => ({}));
  // production CSS serialises colours as lab()/oklch(): resolve through a canvas to rgb before comparing channels
  const bgRgb = await page.evaluate((c) => { if (!c || c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, cs.bg ?? '');
  const rgb = (bgRgb ?? '').match(/[\d.]+/g)?.map(Number) ?? [];
  const isGreen = rgb.length >= 3 ? rgb[1] > rgb[0] + 40 && rgb[1] > rgb[2] : /oklch\(0\.5\d* 0\.1\d* 1[45]\d/.test(cs.bg ?? '');
  ok(isGreen && cs.w >= 140, `${tag} use: large green checkmark (${cs.bg}, ${cs.w}px)`);
  if (reduce) ok(!cs.anim || cs.anim === 'none', `${tag} use: no zoom animation with reduced motion (${cs.anim})`);
  ok(await page.evaluate(() => document.activeElement?.id === 'redeem-confirm-title'), `${tag} use: focus moved to the success heading`);
  ok(await fits(), `${tag} use: success screen has no horizontal scroll`);
  await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-use-success.png` });

  await page.locator('[data-testid=redeem-confirm-continue]').click();
  await page.locator('[data-testid=redeem-confirm-journey]').waitFor({ timeout: 5000 }).catch(() => {});
  ok(norm(await page.locator('[data-testid=redeem-confirm-status]').innerText().catch(() => '')) === T.partial, `${tag} use journey: status "${T.partial}"`);
  ok(money(await page.locator('[data-testid=redeem-confirm-journey-balance]').innerText().catch(() => '')) === money(T.bal30), `${tag} use journey: remaining balance`);
  const jText = money(await page.locator('[data-testid=redeem-confirm-journey] [data-testid=gift-journey]').innerText().catch(() => ''));
  ok(jText.includes(T.journeyPartial) && jText.includes(money(T.bal30)), `${tag} use journey: the use is in the Gift journey with the balance`);
  ok(norm(await page.locator('[data-testid=redeem-confirm-finish]').innerText().catch(() => '')) === T.toMyGift, `${tag} use journey: "${T.toMyGift}"`);
  ok(await fits(), `${tag} use journey: no horizontal scroll`);
  await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-use-journey.png`, fullPage: true });
  await page.locator('[data-testid=redeem-confirm-finish]').click();
  await page.waitForURL(/\/my-gifts\/v-1$/, { timeout: 10000 }).catch(() => {});
  ok(/\/my-gifts\/v-1$/.test(page.url()), `${tag} use: continues to the Gift page (${page.url()})`);

  // ─── 2. Owner Gift page: partly -> fully redeemed, auto-continue ───
  await page.locator('[data-testid=gift-journey]').first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  ok(await overlay.count() === 0, `${tag} detail: an already partly used Gift does not fire on open`);
  S.owner = 2; // staff redeem the remaining €30
  await overlay.waitFor({ timeout: 12000 }).catch(() => {});
  ok(norm(await page.locator('[data-testid=redeem-confirm-full]').innerText().catch(() => '')) === T.full, `${tag} detail: "${T.full}"`);
  await page.waitForTimeout(6800); // auto-continue
  ok(await overlay.getAttribute('data-phase').catch(() => null) === 'journey', `${tag} detail: continues to the journey by itself`);
  ok(norm(await page.locator('[data-testid=redeem-confirm-status]').innerText().catch(() => '')) === T.usedSt, `${tag} detail journey: status "${T.usedSt}"`);
  ok(norm(await page.locator('[data-testid=redeem-confirm-finish]').innerText().catch(() => '')) === T.done, `${tag} detail journey: "${T.done}"`);
  await page.locator('[data-testid=redeem-confirm-finish]').click();
  await page.waitForTimeout(1500);
  ok(await overlay.count() === 0, `${tag} detail: overlay closed`);
  ok(await page.locator('[data-testid=gift-journey]').count() >= 1 && (await page.locator('img[alt="Redemption QR code"]').count()) === 0, `${tag} detail: page now shows the used Gift with its journey`);
  const calls = S.calls.owner; await page.waitForTimeout(9000);
  ok(S.calls.owner === calls, `${tag} detail: polling stops once fully redeemed`);

  // ─── 3. Gift link voucher view (guest, Surprise) ───
  const guest = await browser.newContext({ ...ctxOptions(width, 860), reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await guest.addInitScript(({ l, th }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); }, { l: locale, th: theme });
  await guest.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
  const gp = await guest.newPage(); gp.on('pageerror', (e) => errs.push(e.message));
  await gp.goto(`${APP}/gifts/reveal/tokoffer?view=voucher`, { waitUntil: 'networkidle' });
  await gp.locator('img[alt="Redemption QR code"]').first().waitFor({ timeout: 20000 }).catch(() => {});
  await gp.waitForTimeout(4500);
  ok(S.calls.token >= 1, `${tag} link: status polled on the voucher view (${S.calls.token})`);
  S.token = 1;
  const gOverlay = gp.locator('[data-testid=redeem-confirm]');
  await gOverlay.waitFor({ timeout: 12000 }).catch(() => {});
  ok(norm(await gp.locator('#redeem-confirm-title').innerText().catch(() => '')) === T.title, `${tag} link: title "${T.title}"`);
  const gText = norm(await gOverlay.innerText().catch(() => ''));
  ok(gText.includes(T.offer) && !/€/.test(gText), `${tag} link: Surprise copy, no money amount shown`);
  await gp.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-link-success.png` });
  await gp.locator('[data-testid=redeem-confirm-continue]').click();
  ok(norm(await gp.locator('[data-testid=redeem-confirm-status]').innerText().catch(() => '')) === T.usedSt, `${tag} link journey: status "${T.usedSt}"`);
  ok(await gp.locator('[data-testid=redeem-confirm-journey-balance]').count() === 0, `${tag} link journey: no balance for a Surprise`);
  await gp.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-link-journey.png`, fullPage: true });
  await gp.locator('[data-testid=redeem-confirm-finish]').click();
  await gp.locator('[data-testid=reveal-dead-used]').waitFor({ timeout: 10000 }).catch(() => {});
  ok(await gp.locator('[data-testid=reveal-dead-used]').count() === 1, `${tag} link: page shows the used state after closing`);

  // ─── 4. Sender's own link and the shared Reveal never poll ───
  await gp.goto(`${APP}/gifts/reveal/toksender?view=voucher`, { waitUntil: 'networkidle' });
  await gp.waitForTimeout(6000);
  ok(S.calls.sender === 0, `${tag} sender view: no status polling (${S.calls.sender})`);
  await gp.goto(`${APP}/reveal-share/sharetok`, { waitUntil: 'networkidle' });
  await gp.waitForTimeout(6000);
  ok(S.calls.share === 0, `${tag} shared Reveal: no status polling (${S.calls.share})`);
  ok(await gp.locator('[data-testid=redeem-confirm]').count() === 0, `${tag} shared Reveal: no success screen`);
  await guest.close();

  ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
