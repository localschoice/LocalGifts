// Additional tasks #2 (30 Nov 2026): the Business app's own QR scanner reads real Gift QR codes the way a phone camera films them.
// The camera is scripts/lib/fakeQrCamera.mjs (a canvas stream filming a phone screen with the QR on it), so it runs in Chromium AND
// WebKit (Safari's engine, no BarcodeDetector there: the ZXing fallback is what runs). Every API call is mocked; nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-scanner-30nov.mjs
//   ENGINE=webkit [WEBKIT_PATH=...] [HEADLESS=0] APP=... node scripts/verify-scanner-30nov.mjs
import { mkdirSync } from 'node:fs';
import { engine, ENGINE } from './lib/deviceEnv.mjs';
import { fakeQrCameraScript, fakeQrCameraOptions } from './lib/fakeQrCamera.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || `/tmp/scanner-30nov-shots-${ENGINE}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

// Real credential shapes (BACKEND/services/lg.voucher.service.js): a 43-char base64url redemption token (may hold - and _), the
// 12-char gift_id_public of a Gift issued before Voucher 1.0, and the 64-hex Gift-link token (#70).
const TOKEN = 'aB3_kZ9-qW1xY7mN0pL4rT8vC2sD6fG5hJ1eK0uI3oQ';
const LEGACY = 'Y2PWJg9h-i_q';
const LINK = 'c0ffee'.repeat(10) + 'abcd';
const KNOWN = [TOKEN, LEGACY, LINK];
const PAYLOADS = [
  { name: 'voucher QR (live URL)', text: `https://local-gifts.vercel.app/gifts/redeem/${TOKEN}`, expect: TOKEN },
  { name: 'voucher QR (other frontend URL, trailing slash)', text: `http://localhost:3000/gifts/redeem/${TOKEN}/`, expect: TOKEN },
  { name: 'voucher QR with a query string', text: `https://local-gifts.vercel.app/gifts/redeem/${TOKEN}?src=print`, expect: TOKEN },
  { name: 'pre-Voucher-1.0 QR (gift_id_public)', text: `https://local-gifts.vercel.app/gifts/redeem/${LEGACY}`, expect: LEGACY },
  { name: 'Gift-link QR (#70)', text: `https://local-gifts.vercel.app/gifts/reveal/${LINK}`, expect: LINK },
];

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const CHECK = { gift_id_public: 'LG-TEST1', type: 'value', status: 'delivered', live_eligibility: 'redeemable', value_cents: 2500, balance_cents: 2500, redeemable_here: true, gift_title: 'Cadeautegoed', location_name: 'Bistro Noor' };

const browser = await engine.launch({ headless: process.env.HEADLESS !== '0' });

async function open({ text, scene = {}, mode = 'full', locale = 'nl', width = 390 }) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addInitScript(fakeQrCameraScript, fakeQrCameraOptions(text, scene));
  await ctx.addInitScript(({ s, l, m }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (m === 'full') localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    if (m === 'pin') localStorage.setItem('lg-redeem-pin-session', JSON.stringify({ state: { token: 'pin-jwt', locationId: 'loc-1', expiresAt: Date.now() + 3600e3 }, version: 0 }));
  }, { s: SESSION, l: locale, m: mode });
  const calls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && mode === 'full' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    calls.push({ m: req.method(), p, auth: req.headers().authorization || null });
    if (p === '/api/business/me') return mode === 'full' ? json({ ...BIZ, locale }) : json({ error: 'unauthorized' }, 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    const c = p.match(/\/lg\/scan\/check-gift\/(.+)$/);
    if (c) return KNOWN.includes(decodeURIComponent(c[1])) ? json(CHECK) : json({ error: 'Gift not found' }, 404);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => { if (!/play\(\) request was interrupted|The operation was aborted/.test(e.message)) errs.push(e.message); });
  const checks = () => calls.filter((x) => x.p.includes('/check-gift/'));
  return { ctx, page, calls, errs, checks };
}

async function scanCase(label, opts, expectCode) {
  const { ctx, page, errs, checks } = await open(opts);
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const c = checks();
  ok(page.url().endsWith('/business/redeem/verified'), `${label}: reaches the check screen (${page.url()})`);
  ok(c.length === 1, `${label}: checked exactly once (was ${c.length})`);
  ok(c[0]?.p.endsWith(`/check-gift/${expectCode}`), `${label}: the credential from the QR is checked (${c[0]?.p})`);
  ok(errs.length === 0, `${label}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
  return c;
}

// 1. Every real payload shape, filmed the way a staff phone sees a customer's phone (QR ~30% of a portrait picture, soft, noisy).
for (const pl of PAYLOADS) await scanCase(pl.name, { text: pl.text, scene: { fraction: 0.3, portrait: true } }, pl.expect);

// 2. Distance / angle / orientation the old scanner never read (it needed the QR to fill 45%+ of the picture).
const live = PAYLOADS[0];
for (const [label, scene] of [
  ['QR at 22% of a portrait picture (arm\'s length)', { fraction: 0.22, portrait: true }],
  ['QR at 25%, landscape camera', { fraction: 0.25, portrait: false }],
  ['QR tilted 25 degrees', { fraction: 0.35, portrait: true, rotate: 25 }],
  ['QR off-centre (lower part of the frame)', { fraction: 0.35, portrait: true, offsetY: 0.1 }],
  ['blurry picture', { fraction: 0.3, portrait: true, blur: 2.5 }],
  ['camera without HD (640x480)', { fraction: 0.35, portrait: true, maxLong: 640 }],
]) await scanCase(label, { text: live.text, scene }, TOKEN);

// 3. 320 px phone and desktop width.
await scanCase('320 px wide screen', { text: live.text, scene: { fraction: 0.3 }, width: 320 }, TOKEN);
await scanCase('desktop width', { text: live.text, scene: { fraction: 0.3 }, width: 1280 }, TOKEN);

// 4. Redeem PIN session (shared terminal, no account): the same scanner, the check carries the PIN token.
{
  const c = await scanCase('Redeem PIN mode', { text: live.text, scene: { fraction: 0.3 }, mode: 'pin' }, TOKEN);
  ok(c[0]?.auth === 'Bearer pin-jwt', `Redeem PIN mode: check sent with the PIN session (${c[0]?.auth})`);
}

// 5. Camera request + video element: HD asked with a soft back-camera preference, inline + muted video (iOS Safari requirement).
{
  const { ctx, page } = await open({ text: 'https://example.com/menu', scene: { fraction: 0.3 } });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('qr-video').waitFor({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => {
    const v = document.querySelector('[data-testid=qr-video]');
    return { req: window.__fakeCamera?.requests?.[0], size: window.__fakeCamera?.size, playsinline: v?.hasAttribute('playsinline'), muted: v?.muted, playing: v ? !v.paused && v.videoWidth > 0 : false };
  });
  ok(info.req?.video?.facingMode?.ideal === 'environment', `camera: back camera asked as a preference, not exact (${JSON.stringify(info.req?.video?.facingMode)})`);
  ok((info.req?.video?.width?.ideal ?? 0) >= 1280, `camera: HD resolution asked (${JSON.stringify(info.req?.video?.width)})`);
  ok(info.playsinline && info.muted, `video: playsinline + muted (${info.playsinline}/${info.muted})`);
  ok(info.playing, 'video: camera picture is playing');
  // 6. A QR that is not a Gift (a menu link) is ignored: nothing is checked and the camera keeps running.
  const checks = (await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name))).filter((n) => n.includes('/check-gift/'));
  ok(checks.length === 0 && page.url().endsWith('/business/redeem'), `non-Gift QR: ignored, still scanning (${checks.length} checks)`);
  await page.screenshot({ path: `${SHOTS}/5-scanning.png` });
  await ctx.close();
}

// 7. Camera refused once: a clear message (NL/EN) with Try again, and Try again really restarts the camera and scans.
for (const locale of ['nl', 'en']) {
  const { ctx, page, checks } = await open({ text: live.text, scene: { fraction: 0.3, denyFirst: true }, locale });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'domcontentloaded' });
  const err = page.getByTestId('qr-camera-error');
  await err.waitFor({ timeout: 20000 }).catch(() => {});
  const text = await err.innerText().catch(() => '');
  ok((await err.getAttribute('data-reason').catch(() => null)) === 'permission', `${locale} camera refused: permission message`);
  ok(locale === 'nl' ? /Opnieuw proberen/.test(text) : /Try again/.test(text), `${locale} camera refused: retry button (${text.replace(/\n/g, ' / ')})`);
  await page.screenshot({ path: `${SHOTS}/7-refused-${locale}.png` });
  await err.getByRole('button').click().catch(() => {});
  await page.waitForURL('**/business/redeem/verified', { timeout: 20000 }).catch(() => {});
  ok(page.url().endsWith('/business/redeem/verified') && checks().length === 1, `${locale} Try again: camera restarts and the QR is read (${page.url()})`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n[${ENGINE}] ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
