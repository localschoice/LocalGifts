// Launch domains (11 Dec 2026): routing decisions per address, lib/siteHosts.js. Run: node scripts/verify-site-hosts.mjs
import { routeForHost, safeNext, accessToken } from '../src/lib/siteHosts.js';

let pass = 0; let fail = 0;
function check(name, got, want) {
  const ok = Object.entries(want).every(([k, v]) => got[k] === v);
  if (ok) pass++; else { fail++; console.log('FAIL', name, JSON.stringify(got), 'want', JSON.stringify(want)); }
}
const r = (host, path, extra = {}) => routeForHost({ host, path, search: extra.search ?? '', accessRequired: extra.accessRequired ?? true, hasAccess: extra.hasAccess ?? false });

// Site address
check('site / -> coming soon', r('localgifts.nl', '/'), { type: 'rewrite', path: '/coming-soon' });
check('www / -> coming soon', r('www.localgifts.nl', '/'), { type: 'rewrite', path: '/coming-soon' });
check('site privacy', r('localgifts.nl', '/profile/privacy-policy'), { type: 'next' });
check('site early-access unsubscribe', r('localgifts.nl', '/early-access/unsubscribe'), { type: 'next' });
check('site gift link -> app', r('localgifts.nl', '/gifts/reveal/abc', { search: '?x=1' }), { type: 'redirect', url: 'https://app.localgifts.nl/gifts/reveal/abc?x=1' });
check('site discover -> app', r('localgifts.nl', '/discover'), { type: 'redirect', url: 'https://app.localgifts.nl/discover' });
check('site business -> business', r('localgifts.nl', '/business/sign-in'), { type: 'redirect', url: 'https://business.localgifts.nl/business/sign-in' });
check('site profile (not legal) -> app', r('localgifts.nl', '/profile'), { type: 'redirect', url: 'https://app.localgifts.nl/profile' });
check('site host with port', r('LocalGifts.nl:443', '/'), { type: 'rewrite' });

// Business address
check('business /', r('business.localgifts.nl', '/'), { type: 'next' });
check('business app', r('business.localgifts.nl', '/business/home'), { type: 'next' });
check('business contact', r('business.localgifts.nl', '/contact'), { type: 'next' });
check('business sign-in stays', r('business.localgifts.nl', '/sign-in', { search: '?next=/business' }), { type: 'next' });
check('business discover -> app', r('business.localgifts.nl', '/discover'), { type: 'redirect', url: 'https://app.localgifts.nl/discover' });

// App address, gated
check('app / gated', r('app.localgifts.nl', '/'), { type: 'gate', noindex: true });
check('app discover gated', r('app.localgifts.nl', '/discover'), { type: 'gate' });
check('app checkout payment gated', r('app.localgifts.nl', '/checkout/123/payment'), { type: 'gate' });
check('app thank-you open', r('app.localgifts.nl', '/checkout/thank-you'), { type: 'next', noindex: true });
check('app reveal open', r('app.localgifts.nl', '/gifts/reveal/tok'), { type: 'next' });
check('app redeem open', r('app.localgifts.nl', '/gifts/redeem/tok'), { type: 'next' });
check('app business open', r('app.localgifts.nl', '/business/onboarding/review'), { type: 'next' });
check('app auth callback open', r('app.localgifts.nl', '/auth/callback'), { type: 'next' });
check('app toegang open', r('app.localgifts.nl', '/toegang'), { type: 'next' });
check('app sign-in open', r('app.localgifts.nl', '/sign-in'), { type: 'next' });
check('app invite open', r('app.localgifts.nl', '/invite/tok'), { type: 'next' });
check('app invites (own list) gated', r('app.localgifts.nl', '/invites'), { type: 'gate' });
check('app giftsX prefix not open', r('app.localgifts.nl', '/giftsx'), { type: 'gate' });
check('app with access', r('app.localgifts.nl', '/discover', { hasAccess: true }), { type: 'next', noindex: true });
check('app no code set', r('app.localgifts.nl', '/discover', { accessRequired: false }), { type: 'next', noindex: false });
check('vercel.app gated', r('local-gifts.vercel.app', '/discover'), { type: 'gate' });
check('localhost never gated', r('localhost:3150', '/discover'), { type: 'next' });

// Selected · Haarlem 30 personal links: business address, no access code, never indexed
const T = 'A'.repeat(43);
check('selected on business', r('business.localgifts.nl', `/selected/${T}`), { type: 'next', noindex: true });
check('selected on site -> business', r('localgifts.nl', `/selected/${T}`), { type: 'redirect', url: `https://business.localgifts.nl/selected/${T}` });
check('selected on app not gated', r('app.localgifts.nl', `/selected/${T}`, { accessRequired: true, hasAccess: false }), { type: 'next', noindex: true });

// safeNext
check('safeNext path', { v: safeNext('/discover?a=1') }, { v: '/discover?a=1' });
check('safeNext protocol-relative', { v: safeNext('//evil.com') }, { v: '/' });
check('safeNext absolute', { v: safeNext('https://evil.com') }, { v: '/' });
check('safeNext backslash', { v: safeNext('/\\evil.com') }, { v: '/' });
check('safeNext empty', { v: safeNext(undefined) }, { v: '/' });

// token
const a = await accessToken('abc'); const b = await accessToken('abc'); const c = await accessToken('abd');
check('token stable', { v: a === b && a.length === 64 }, { v: true });
check('token differs', { v: a !== c && !a.includes('abc') }, { v: true });

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
