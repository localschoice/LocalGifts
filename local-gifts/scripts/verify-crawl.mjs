// Whole-app crawl (pre-deploy check, 23 Nov 2026): opens every page as a guest, a signed-in customer and a business, follows every
// internal link found on those pages (one level deeper), and fails on: a crashed page (page error / "Application error"), the Next 404
// page, a horizontal page overflow on a phone, or a broken internal link. Every API call is answered in the browser with realistic empty
// data; nothing leaves localhost.   APP=http://localhost:3100 node scripts/verify-crawl.mjs
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const LOCALE = process.env.LOCALE || 'nl';
const WIDTH = Number(process.env.WIDTH || 390);
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'qa@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'QA' } };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const LOC = { id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true };

const GUEST = ['/', '/about', '/how-it-works', '/contact', '/coming-soon', '/support', '/suggest-a-local-favourite', '/sign-in', '/sign-up', '/forgot-password',
  '/home', '/discover', '/discover/places', '/discover/search', '/give', '/give/wish', '/give/occasions', ...(process.env.GEVEN_V2 === '1' ? ['/give/stories'] : []), '/give/personalise', '/calendar',
  '/profile/terms', '/profile/privacy-policy', '/profile/cookies', '/profile/legal', '/onboarding', '/business', '/business/sign-in',
  '/wishlist/unknownunknownunknownunknownunknown12', '/state/error', '/state/invalid-link', '/state/payment-failed', '/state/delivery-failed', '/state/empty-results', '/checkout/thank-you'];
const CUSTOMER = ['/home', '/my-gifts', '/my-gifts/bought', '/my-gifts/used', '/my-gifts/history', '/given', '/given/scheduled', '/favorites', '/favorites/places', '/favorites/wishlist',
  '/profile', '/profile/details', '/profile/settings', '/profile/preferences', '/profile/privacy-choices', '/calendar']; // LG Card pages (/cards, /discover/cards) are off by feature flag
const BUSINESS = ['/business/home', '/business/gifts', '/business/gifts/create/details', '/business/menu', '/business/menu/photos', '/business/menu/structured',
  '/business/more', '/business/more/account', '/business/more/business-preferences', '/business/more/billing', '/business/more/delivery', '/business/more/gallery',
  '/business/more/help', '/business/more/hours', '/business/more/hours/exceptions', '/business/more/payouts', '/business/more/preferences', '/business/more/profile',
  '/business/more/promote', '/business/more/reviews', '/business/more/team', '/business/orders', '/business/redeem', '/business/redeem/activity', '/business/sales',
  '/business/store-preview'];

const browser = await chromium.launch();
async function persona(kind) {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 900 ? 900 : 844 } });
  await ctx.addInitScript(({ s, signed, l }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (signed) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { s: SESSION, signed: kind !== 'guest', l: LOCALE });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/business/me') return kind === 'business' ? json(BIZ) : json({ error: 'not_a_business' }, kind === 'customer' ? 403 : 401);
    if (p === '/api/business/locations') return json([LOC]);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return kind === 'guest' ? json({ error: 'x' }, 401) : json({ id: USER.id, email: USER.email, first_name: 'QA', onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (/\/api\/lg\/me\/(gifts|cards|given)/.test(p)) return json({ items: [], page: 1, limit: 20, total: 0 });
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/lg/occasion-pages') return json({ occasions: [] });
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p.endsWith('/lg/gifts') && p.startsWith('/api/business')) return json({ location: LOC, gifts: [] });
    if (p.endsWith('/preferences') && p.startsWith('/api/business')) return json({ available: true, groups: [] });
    if (p.endsWith('/dashboard') || p.endsWith('/home')) return json({});
    if (p.endsWith('/promote') && p.startsWith('/api/business')) return json({ url: 'https://local-gifts.vercel.app/place/loc-1', businessName: 'Bistro Noor', qrCodeDataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
    // the live case found by this crawl: weekly_hours NULL (the server now derives a full week; the page must never crash on it either)
    if (p.endsWith('/hours') && p.startsWith('/api/business')) return json({ id: 'loc-1', opening_hours: { monday: '09:00-18:00' }, weekly_hours: null, timezone: null, pending_review: false });
    return json([]);
  });
  return ctx;
}

const seen = new Map(); // path -> status
async function visit(ctx, path, tag, collect) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  let status = 0;
  try {
    const res = await page.goto(`${APP}${path}`, { waitUntil: 'networkidle', timeout: 45000 });
    status = res?.status() ?? 0;
    await page.waitForTimeout(600);
  } catch (e) { errs.push(`navigation: ${e.message.split('\n')[0]}`); }
  const body = await page.locator('body').innerText().catch(() => '');
  const notFound = /This page could not be found|404\s*\|/.test(body) || status === 404;
  const crashed = /Application error|Unhandled Runtime Error/.test(body);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1).catch(() => false);
  ok(!notFound, `${tag} ${path}: page exists (${status})`);
  ok(!crashed && errs.length === 0, `${tag} ${path}: no crash / page error ${errs.slice(0, 2).join(' | ')}`);
  ok(!overflow, `${tag} ${path}: no horizontal overflow at ${WIDTH}px`);
  let links = [];
  if (collect) {
    links = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href'))).catch(() => []);
  }
  await page.close();
  return links.filter((h) => h && h.startsWith('/') && !h.startsWith('//') && !/\.(png|jpe?g|svg|pdf|webp)$/i.test(h)).map((h) => h.split('#')[0]).filter(Boolean);
}

for (const [kind, list] of [['guest', GUEST], ['customer', CUSTOMER], ['business', BUSINESS]]) {
  const ctx = await persona(kind);
  const found = new Set();
  for (const path of list) {
    for (const l of await visit(ctx, path, kind, true)) found.add(l);
    seen.set(`${kind}:${path}`, true);
  }
  // one level deeper: every internal link on those pages
  const extra = [...found].filter((l) => !list.includes(l) && !seen.has(`${kind}:${l}`));
  for (const path of extra) { await visit(ctx, path, `${kind} (link)`, false); seen.set(`${kind}:${path}`, true); }
  console.log(`${kind}: ${list.length} pages + ${extra.length} linked pages`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
