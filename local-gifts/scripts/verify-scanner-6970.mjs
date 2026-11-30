// #69 + #70 (19 Nov 2026): business QR scanner and the "linked to another account" error, in a real browser with a fake camera.
// Chromium's fake camera plays a generated video of a real QR code (scripts/lib/qrY4m.mjs), so the real scanner decoder runs. Realistic
// distances, WebKit and every payload shape: scripts/verify-scanner-30nov.mjs.
// Every API call is mocked in the browser; nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-scanner-6970.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { writeQrY4m } from './lib/qrY4m.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/scanner-6970-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const TOKEN = 'rt_' + 'Q'.repeat(40); // a redemption token (43 chars)
const LINK = 'c0ffee'.repeat(10) + 'abcd'; // a Gift-link secure_token (64 hex)
const VIDEOS = {
  voucher: writeQrY4m(`https://local-gifts.vercel.app/gifts/redeem/${TOKEN}`, `${SHOTS}/voucher.y4m`),
  unknown: writeQrY4m('https://local-gifts.vercel.app/gifts/redeem/UNKNOWNcode123', `${SHOTS}/unknown.y4m`),
  link: writeQrY4m(`https://local-gifts.vercel.app/gifts/reveal/${LINK}`, `${SHOTS}/link.y4m`),
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const CHECK = { gift_id_public: 'LG-TEST1', type: 'value', status: 'delivered', live_eligibility: 'redeemable', value_cents: 2500, balance_cents: 2500, redeemable_here: true, gift_title: 'Cadeautegoed', location_name: 'Bistro Noor' };
const TEASER = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Hoi', video_message_url: null, occasion: null, occasion_reveal: null, opened: false, locale: 'nl' };

async function open({ video = null, camera = true, business = true, locale = 'nl', width = 390 }) {
  const args = video ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] : [];
  const browser = await chromium.launch({ args });
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, permissions: camera ? ['camera'] : [] });
  await ctx.addInitScript(({ s, l, signedIn }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (signedIn) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { s: SESSION, l: locale, signedIn: business !== 'guest' });
  const calls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    calls.push({ m: req.method(), p, body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
    if (p === '/api/business/me') return business === true ? json({ ...BIZ, locale }) : json({ error: 'forbidden' }, business === 'guest' ? 401 : 403);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    const c = p.match(/\/lg\/scan\/check-gift\/(.+)$/);
    if (c) return [TOKEN, LINK].includes(decodeURIComponent(c[1])) ? json(CHECK) : json({ error: 'Gift not found' }, 404);
    if (p.endsWith('/lg/scan/redeem')) return json({ status: 'partially_redeemed', balance_cents: 1500 });
    if (p === `/api/lg/reveal/${LINK}/teaser`) return json({ ...TEASER, locale }); // the Gift link page speaks the purchase language
    if (p === `/api/lg/reveal/${LINK}/claim`) return business === true ? json({ error: 'business_account' }, 403) : json({ error: 'already_claimed' }, 409);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => { if (!/play\(\) request was interrupted/.test(e.message)) errs.push(e.message); });
  return { browser, page, calls, errs, checks: () => calls.filter((x) => x.p.includes('/check-gift/')) };
}
const settle = (page, ms = 6000) => page.waitForTimeout(ms);

// 1. Valid voucher QR: read once, checked once, redeemed with the scanned credential.
{
  const { browser, page, calls, errs, checks } = await open({ video: VIDEOS.voucher });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 20000 }).catch(() => {});
  await settle(page, 3000);
  ok(page.url().endsWith('/business/redeem/verified'), `valid QR: opens the check screen (${page.url()})`);
  ok(checks().length === 1, `valid QR: checked exactly once (was ${checks().length})`);
  ok(checks()[0]?.p.endsWith(`/check-gift/${TOKEN}`), 'valid QR: the redemption token from the QR is checked');
  await page.screenshot({ path: `${SHOTS}/1-verified.png` });
  await page.locator('input[inputmode=decimal], input[type=number]').first().fill('10').catch(() => {});
  await page.getByRole('button', { name: /Verzilvering bevestigen/ }).click().catch(() => {});
  await page.waitForTimeout(1500);
  const redeem = calls.find((x) => x.p.endsWith('/lg/scan/redeem'));
  ok(redeem?.body?.gift_id_public === TOKEN && redeem?.body?.amount_cents === 1000, `valid QR: redeem sends credential + amount (${JSON.stringify(redeem?.body)})`);
  ok(errs.length === 0, `valid QR: no page errors ${errs.join(' | ')}`);
  await browser.close();
}
// 2. Unknown QR: one check, "not found" screen, no repeated checks that would run into the lockout.
{
  const { browser, page, checks } = await open({ video: VIDEOS.unknown });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 20000 }).catch(() => {});
  await settle(page, 4000);
  ok(checks().length === 1, `unknown QR: checked exactly once, no lockout loop (was ${checks().length})`);
  ok(page.url().endsWith('/business/redeem/verified'), 'unknown QR: shows the result screen');
  await page.screenshot({ path: `${SHOTS}/2-unknown.png` });
  await browser.close();
}
// 3. #70: a QR of the recipient's Gift link, scanned in the staff scanner, goes to the staff check (never the recipient page).
{
  const { browser, page, checks } = await open({ video: VIDEOS.link });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 20000 }).catch(() => {});
  await settle(page, 2000);
  ok(checks().length === 1 && checks()[0].p.endsWith(`/check-gift/${LINK}`), 'Gift-link QR: checked at the staff check');
  ok(page.url().endsWith('/business/redeem/verified'), 'Gift-link QR: staff check screen, not the recipient page');
  await browser.close();
}
// 4. Camera blocked: a clear NL / EN message and a retry button (no dead end).
for (const locale of ['nl', 'en']) {
  const { browser, page } = await open({ camera: false, locale });
  await page.goto(`${APP}/business/redeem`, { waitUntil: 'networkidle' });
  const err = page.getByTestId('qr-camera-error');
  await err.waitFor({ timeout: 15000 }).catch(() => {});
  const text = await err.innerText().catch(() => '');
  ok(locale === 'nl' ? /camera|Camera/.test(text) && /Opnieuw proberen/.test(text) : /Try again/.test(text), `${locale} camera blocked: message + retry (${text.replace(/\n/g, ' / ')})`);
  await page.screenshot({ path: `${SHOTS}/4-camera-${locale}.png` });
  await browser.close();
}
// 5. /business/redeem?code=… checks straight away.
{
  const { browser, page, checks } = await open({});
  await page.goto(`${APP}/business/redeem?code=${TOKEN}`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 15000 }).catch(() => {});
  ok(checks().length === 1 && checks()[0].p.endsWith(TOKEN), '?code: checked once straight away');
  await browser.close();
}
// 6. Voucher QR opened with the phone's normal camera, signed in as a business: forwarded to the staff check with the code.
{
  const { browser, page, checks } = await open({});
  await page.goto(`${APP}/gifts/redeem/${TOKEN}`, { waitUntil: 'networkidle' });
  await page.waitForURL('**/business/redeem/verified', { timeout: 15000 }).catch(() => {});
  ok(page.url().endsWith('/business/redeem/verified') && checks().some((x) => x.p.endsWith(TOKEN)), `phone camera + business: forwarded to the staff check (${page.url()})`);
  await browser.close();
}
// 7. Same link for a guest: stays on the landing page, staff button carries the code, nothing is looked up.
{
  const { browser, page, checks } = await open({ business: 'guest' });
  await page.goto(`${APP}/gifts/redeem/${TOKEN}`, { waitUntil: 'networkidle' });
  await settle(page, 1500);
  ok(page.url().includes(`/gifts/redeem/${TOKEN}`), 'phone camera + guest: stays on the landing page');
  ok((await page.getByTestId('redeem-landing-staff').getAttribute('href')) === `/business/redeem?code=${TOKEN}`, 'guest landing: staff button carries the code');
  ok(checks().length === 0, 'guest landing: nothing looked up');
  await browser.close();
}
// 8. #70 exact reproduction: Gift link opened on a device signed in as a business. Business screen, never "linked to another account".
for (const locale of ['nl', 'en']) {
  const { browser, page, errs } = await open({ locale });
  await page.goto(`${APP}/gifts/reveal/${LINK}`, { waitUntil: 'networkidle' });
  const screen = page.getByTestId('reveal-business-account');
  await screen.waitFor({ timeout: 15000 }).catch(() => {});
  const text = await screen.innerText().catch(() => '');
  ok(await screen.count() === 1, `${locale} Gift link as business: business screen shown`);
  ok(!/gekoppeld aan een ander account|linked to another account/.test(await page.locator('body').innerText()), `${locale} Gift link as business: no "linked to another account"`);
  ok(locale === 'nl' ? /ingelogd als zaak/.test(text) : /signed in as a business/.test(text), `${locale} business screen copy: ${text.replace(/\n/g, ' / ')}`);
  const href = await page.getByRole('link', { name: locale === 'nl' ? /Cadeau verzilveren/ : /Redeem this Gift/ }).getAttribute('href').catch(() => null);
  ok(href === `/business/redeem?code=${LINK}`, `${locale} business screen: redeem button goes to the staff check (${href})`);
  await page.screenshot({ path: `${SHOTS}/8-reveal-business-${locale}.png` });
  ok(errs.length === 0, `${locale} reveal: no page errors ${errs.join(' | ')}`);
  await browser.close();
}
// 9. A normal signed-in customer who is not the owner still gets the protective screen (recipient protection unchanged).
{
  const { browser, page } = await open({ business: false });
  await page.goto(`${APP}/gifts/reveal/${LINK}`, { waitUntil: 'networkidle' });
  await page.getByTestId('reveal-already-linked').waitFor({ timeout: 15000 }).catch(() => {});
  ok(await page.getByTestId('reveal-already-linked').count() === 1, 'other customer: protective "already saved" screen unchanged');
  await browser.close();
}

for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
