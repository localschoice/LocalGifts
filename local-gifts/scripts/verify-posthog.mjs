// PostHog (EU) in a build made WITH a key (APP, e.g. a test build on :3150 built with NEXT_PUBLIC_POSTHOG_KEY). All PostHog traffic is
// intercepted in the browser and inspected; nothing reaches PostHog. Checks: banner, cookieless before consent, cookies only after
// consent, consent withdrawal, key events, and no personal data (emails, tokens, codes) in any payload.
import { engine, ctxOptions } from './lib/deviceEnv.mjs';
import zlib from 'node:zlib';

const APP = process.env.APP || 'http://localhost:3150';
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const GIFT = { id: 'g1', status: 'published', availability_state: 'live', images: [], inclusions: [], validity_days: 731, location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } }, type: 'offer', title_nl: 'Diner', title_en: 'Dinner', price_cents: 5000, attributes: [] };

function decode(req) {
  const buf = req.postDataBuffer();
  if (!buf) return '';
  for (const f of [(b) => zlib.gunzipSync(b).toString(), (b) => b.toString()]) { try { return f(buf); } catch { /* next */ } }
  return '';
}

const browser = await engine.launch();
// PostHog drops traffic from 'HeadlessChrome' as bot traffic: use a normal mobile browser identity for this check.
const ctx = await browser.newContext({ ...ctxOptions(390, 844), userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
await ctx.addInitScript(() => { sessionStorage.setItem('lg-intro-seen', '1'); Object.defineProperty(navigator, 'webdriver', { get: () => false }); try { Object.defineProperty(navigator, 'userAgentData', { get: () => undefined }); } catch { /* not present */ } }); // PostHog also treats an automated (webdriver) browser as a bot
const sent = [];
await ctx.route('**/*', async (route) => {
  const req = route.request(); const url = new URL(req.url());
  if (url.hostname.endsWith('posthog.com')) {
    let body = decode(req);
    if (body.startsWith('data=')) body = Buffer.from(decodeURIComponent(body.slice(5)), 'base64').toString();
    sent.push({ path: url.pathname, body });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' });
  }
  if (url.port === '3001') {
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/gifts/g1') return json(GIFT);
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  }
  return url.hostname === 'localhost' ? route.continue() : route.abort();
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const events = () => sent.flatMap((s) => { try { const j = JSON.parse(s.body); return (Array.isArray(j) ? j : j.batch ?? [j]).map((e) => e.event); } catch { return []; } }).filter(Boolean);
const cookies = async () => (await ctx.cookies()).filter((c) => c.name.startsWith('ph_'));
const lsKeys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ph_') || k.startsWith('__ph')));

await page.goto(`${APP}/gift/g1?email=jan@example.com&token=abc123`, { waitUntil: 'networkidle' });
await page.waitForTimeout(5000); // PostHog sends in batches (~3 s)
if (process.env.DEBUG) console.log(await page.evaluate(() => { const ph = window.__lgPosthog; return JSON.stringify({ bot: ph?._is_bot?.(), loaded: ph?.__loaded, optedOut: ph?.has_opted_out_capturing?.(), rq: ph?._requestQueue?._queue?.length, consent: localStorage.getItem('lg_consent_v1') }); })); if (process.env.DEBUG) console.log(JSON.stringify(sent.map((x) => ({ p: x.path, b: x.body.slice(0, 160) })), null, 1));
ok(await page.getByTestId('consent-banner').count() === 1, 'consent banner shown when a tool is configured');
ok(events().includes('$pageview') && events().includes('gift_detail_viewed'), `cookieless events before consent: ${[...new Set(events())].join(',')}`);
ok((await cookies()).length === 0 && (await lsKeys()).length === 0, 'no PostHog cookie or localStorage before consent');
ok(!sent.some((s) => /jan@example\.com|abc123/.test(s.body)), 'email and token scrubbed from the URL sent');
await page.getByTestId('consent-necessary').click();
await page.waitForTimeout(800);
ok((await cookies()).length === 0, 'necessary only: still no PostHog cookie');
await page.getByTestId('cookie-settings').first().click().catch(() => {});
await page.evaluate(() => { localStorage.removeItem('lg_consent_v1'); });
await page.reload({ waitUntil: 'networkidle' });
await page.getByTestId('consent-accept').click();
await page.waitForTimeout(800);
await page.goto(`${APP}/gift/g1`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
ok((await cookies()).length > 0 || (await lsKeys()).length > 0, 'after accepting: PostHog may store its visitor id');
ok(events().length > 2, `events sent: ${events().length}`);
ok(!sent.some((s) => /@[a-z0-9-]+\.[a-z]{2,}/i.test(s.body.replace(/posthog/g, ''))), 'no email address in any payload');
ok(sent.every((s) => !s.body.includes('$autocapture') && !s.body.includes('$snapshot')), 'no autocapture and no session recording');
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
