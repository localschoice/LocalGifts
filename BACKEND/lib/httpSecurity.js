/**
 * lib/httpSecurity.js
 *
 * CORS origin rule and standard security headers for the API (used by app.js).
 */

// Local development origins: exactly http://localhost:<port> or http://127.0.0.1:<port>. The old check was
// `origin.startsWith("http://localhost")`, which also let in e.g. http://localhost.attacker.com with credentials.
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * @param {string|undefined} origin  the request's Origin header (absent for server-to-server calls, curl, Mollie webhooks)
 * @param {{ allowed: string[], allowLocal: boolean }} opts  allowLocal is false on the production deployment: local frontends talk
 *   to a local backend (NEXT_PUBLIC_API_URL), so production never needs a localhost origin.
 */
export function isAllowedOrigin(origin, { allowed, allowLocal }) {
  if (!origin) return true;
  if (allowLocal && LOCAL_ORIGIN.test(origin)) return true;
  return allowed.includes(origin);
}

// What the `helmet` package would set, kept inline. This is a JSON API that never serves a page, so the Content-Security-Policy is
// the strictest one. Cross-Origin-Resource-Policy is deliberately NOT set: the frontends on other origins load files from this API.
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-DNS-Prefetch-Control": "off",
  "X-Permitted-Cross-Domain-Policies": "none",
};

export function securityHeaders(req, res, next) {
  res.set(SECURITY_HEADERS);
  next();
}
