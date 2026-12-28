/**
 * Launch domains (11 Dec 2026). One app serves three addresses:
 *   localgifts.nl / www.localgifts.nl  Coming Soon (plus its legal / contact pages)
 *   business.localgifts.nl             Business page (the PRE_LAUNCH "/") and the business app (/business/...)
 *   app.localgifts.nl                  the full app, behind an access code while APP_ACCESS_CODE is set
 * Paths that do not belong on the site or business address are sent to the app address, so a shared link on the wrong host still works.
 * The access code does not apply to Gift links, payment return pages, redemption, the business app (onboarding) or sign-in pages.
 * Any other host (local development, *.vercel.app previews) gets the same access rule as the app address, except localhost.
 *
 * Pure decision logic, no Next.js imports: src/proxy.js applies the answer, scripts/verify-site-hosts.mjs tests it.
 */
export const SITE_HOSTS = ['localgifts.nl', 'www.localgifts.nl'];
export const BUSINESS_HOST = 'business.localgifts.nl';
export const APP_ORIGIN = 'https://app.localgifts.nl';
export const BUSINESS_ORIGIN = `https://${BUSINESS_HOST}`;

export const ACCESS_COOKIE = 'lg_access';
export const ACCESS_PATH = '/toegang';

// Pages a visitor of the Coming Soon / Business page may open without leaving that address.
const PUBLIC_PAGES = ['/coming-soon', '/early-access', '/suggest-a-local-favourite', '/contact', '/support', '/profile/privacy-policy', '/profile/terms', '/profile/cookies', '/profile/legal'];

// Sign-in / sign-up / password / email-confirmation pages: shared by customers and businesses (unified login).
const AUTH_PAGES = ['/auth', '/sign-in', '/sign-up', '/forgot-password', '/reset-password'];

// Open on the app address without the access code.
const OPEN_ON_APP = [
  ACCESS_PATH,
  '/business', // business app: sign-in, registration, onboarding, redeem
  '/gifts', // Gift links: reveal, redeem (QR), review
  '/gift-terms',
  '/reveal-share',
  '/invite',
  '/cards/reveal',
  '/wishlist',
  '/checkout/thank-you', // Mollie return page
  ...AUTH_PAGES,
  '/contact-preferences',
  '/state',
  ...PUBLIC_PAGES,
];

const under = (path, prefixes) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export function normaliseHost(host) {
  return String(host || '').toLowerCase().split(':')[0];
}

const isLocal = (host) => host === 'localhost' || host === '127.0.0.1';

/**
 * @returns {{ type: 'next' } | { type: 'rewrite', path: string } | { type: 'redirect', url: string } | { type: 'gate' }}
 *   plus `noindex: true` when the response must not be indexed.
 */
export function routeForHost({ host, path, search = '', accessRequired, hasAccess }) {
  const h = normaliseHost(host);
  const rest = `${path}${search}`;

  // Selected · Haarlem 30 (28 Dec 2026): personal invitation links live on the business address, need no account and no access code.
  // On the site address they move to the business address; elsewhere (app, previews, local) they stay open, never indexed.
  if (under(path, ['/selected'])) {
    if (SITE_HOSTS.includes(h)) return { type: 'redirect', url: `${BUSINESS_ORIGIN}${rest}` };
    return { type: 'next', noindex: true };
  }

  if (SITE_HOSTS.includes(h)) {
    if (path === '/') return { type: 'rewrite', path: '/coming-soon' };
    if (under(path, PUBLIC_PAGES)) return { type: 'next' };
    if (under(path, ['/business'])) return { type: 'redirect', url: `${BUSINESS_ORIGIN}${rest}` };
    return { type: 'redirect', url: `${APP_ORIGIN}${rest}` };
  }

  if (h === BUSINESS_HOST) {
    if (path === '/' || under(path, ['/business', ...AUTH_PAGES, ...PUBLIC_PAGES])) return { type: 'next' };
    return { type: 'redirect', url: `${APP_ORIGIN}${rest}` };
  }

  // App address (and previews). Local development is never gated.
  if (!accessRequired || isLocal(h) || hasAccess || under(path, OPEN_ON_APP)) return { type: 'next', noindex: accessRequired };
  return { type: 'gate', noindex: true };
}

/** Value stored in the access cookie: a hash of the code, so the code itself is never kept in the browser. */
export async function accessToken(code) {
  const data = new TextEncoder().encode(`lg-access:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only same-site relative paths are allowed as the page to return to after entering the code. */
export function safeNext(next) {
  const n = String(next || '/');
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/';
}
