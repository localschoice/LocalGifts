/**
 * This backend serves the shared customer-auth endpoints (`/api/auth/*` —
 * register, login, forgot-password, resend-verification; see API_DOCS.md §2)
 * for TWO separate frontend apps: LC (`hiddenlocals`, the original
 * customer-facing app) and LG (LocalGifts, `local-gifts`, this project's
 * current focus). Both call the exact same routes — a single static
 * `FRONTEND_URL` can't be right for both, so a verification/reset email
 * needs to know which app the request actually came from to link back to
 * the right one (2026-09-07, direct user request/fix).
 *
 * Resolved from the request's own `Origin` header — sent automatically by
 * every real browser `fetch`/XHR call, and already the exact signal
 * `app.js`'s own CORS allow-list checks requests against. NOT trusted
 * blindly for anything beyond picking one of these two URLs: a non-browser
 * caller can set an arbitrary `Origin` header (CORS only stops a BROWSER
 * from reading a cross-origin response, it doesn't stop a raw HTTP client
 * from sending the request at all), so an unrecognized origin falls back to
 * LC rather than being trusted as a redirect target itself. Worst case of a
 * wrong guess here is a link pointing at the sister app instead of the
 * right one — annoying, not a security compromise, since the resolved value
 * is always one of our own two apps, never an attacker-supplied domain.
 */
// Exported for call sites that are unambiguously LG-only regardless of the
// request's own Origin header — e.g. business self-registration
// (business.auth.service.js), which only ever lives on the LG frontend, so
// there's no real "which app is this?" question to resolve from a header.
export const LG_CANONICAL_ORIGIN = 'https://local-gifts.vercel.app';

const LG_ORIGINS = new Set([
  LG_CANONICAL_ORIGIN,
  'http://localhost:3000',
]);

const LC_ORIGINS = new Set([
  'https://hiddenlocals.vercel.app',
  'https://locals-choice.vercel.app',
  'http://localhost:3002',
]);

/**
 * True when the request comes from the LocalGifts frontend (as opposed to Locals Choice). Used to pick the
 * brand of auth emails (verification / password reset): a LocalGifts customer or business must never get
 * an email that says "Locals Choice". Same origin rules as resolveFrontendUrl below.
 */
export function isLgOrigin(originHeader) {
  const lgUrl = (process.env.LG_FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return !!originHeader && (LG_ORIGINS.has(originHeader) || originHeader === lgUrl);
}

/**
 * @param {string | undefined} originHeader - `req.headers.origin` from the
 *   incoming request.
 * @returns {string} the base URL of the frontend app that should receive
 *   auth-flow links (verification, password reset) for this request.
 */
export function resolveFrontendUrl(originHeader) {
  const lgUrl = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const lcUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

  // Review #7 (password reset "link isn't valid"): the configured LG frontend
  // is always an LG origin, even if it isn't the vercel.app one hardcoded above
  // (e.g. a custom domain). Without this, a reset email requested from that
  // domain would link to the sister LC app, which has no matching reset page.
  const lgOrigin = lgUrl.replace(/\/+$/, '');
  if (originHeader && (LG_ORIGINS.has(originHeader) || originHeader === lgOrigin)) return lgUrl;
  if (originHeader && LC_ORIGINS.has(originHeader)) return lcUrl;

  // Unknown/missing origin (non-browser call, e.g. a script or an app not
  // in the list above) — default to LC, matching this backend's behavior
  // before this resolver existed (it always used FRONTEND_URL).
  return lcUrl;
}
