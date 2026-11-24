/**
 * Gift links carry secrets (reveal/redeem/review tokens, terms tokens) and account pages carry personal ids. Spec section 16: these
 * must never reach logs or analytics. Every URL that leaves the browser for PostHog or Meta goes through here first.
 */
const PATH_RULES = [
  [/^\/gifts\/(reveal|redeem|review)\/[^/]+/, '/gifts/$1/[token]'],
  [/^\/cards\/reveal\/[^/]+/, '/cards/reveal/[token]'],
  [/^\/gift-terms\/[^/]+/, '/gift-terms/[token]'],
  [/^\/my-gifts\/cards\/[^/]+/, '/my-gifts/cards/[id]'],
  [/^\/my-gifts\/(?!cards(\/|$))[^/]+/, '/my-gifts/[id]'],
  [/^\/given\/[^/]+/, '/given/[id]'],
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEPT_QUERY = /^(utm_(source|medium|campaign|term|content)|qr|locale)$/;

/** Pages where the Meta Pixel never fires (tokens, account data, password reset). */
const NO_PIXEL = /^\/(gifts|cards\/reveal|gift-terms|my-gifts|given|profile|reset-password|forgot-password|auth|state)(\/|$)/;
export const isPixelBlockedPath = (pathname = '') => NO_PIXEL.test(pathname);

export function sanitizePath(pathname = '/') {
  let path = pathname || '/';
  for (const [re, replacement] of PATH_RULES) {
    if (re.test(path)) { path = path.replace(re, replacement); break; }
  }
  // Safety net for any other long, token-looking segment (a Gift or place UUID is kept: it is a public catalogue id).
  return path.split('/').map((seg) => (seg.length >= 20 && !UUID.test(seg) && !seg.startsWith('[') ? '[redacted]' : seg)).join('/');
}

/** Same-origin URL: path sanitised, only campaign query params kept, hash dropped. Another origin: only its origin. */
export function sanitizeUrl(href) {
  if (typeof href !== 'string' || !href) return href;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://localgifts.invalid';
    const url = new URL(href, base);
    if (typeof window !== 'undefined' && url.origin !== window.location.origin) return url.origin;
    const kept = new URLSearchParams();
    url.searchParams.forEach((v, k) => { if (KEPT_QUERY.test(k)) kept.append(k, v.slice(0, 200)); });
    const query = kept.toString();
    return `${url.origin}${sanitizePath(url.pathname)}${query ? `?${query}` : ''}`;
  } catch {
    return null;
  }
}

/** PostHog before_send: scrubs every url/path/referrer property, including the person $set / $set_once copies. */
export function scrubEvent(event) {
  if (!event) return event;
  const scrub = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value !== 'string') continue;
      const k = key.toLowerCase();
      if (k.includes('pathname')) obj[key] = sanitizePath(value);
      else if (k.includes('url') || k.includes('referrer') || k === '$href') obj[key] = value.startsWith('$') ? value : sanitizeUrl(value);
    }
  };
  scrub(event.properties);
  scrub(event.$set);
  scrub(event.$set_once);
  scrub(event.properties?.$set);
  scrub(event.properties?.$set_once);
  return event;
}
