/**
 * middleware/publicFormThrottle.js
 *
 * W04 "basic spam protection" for the public website forms (contact, early access, local tip). They already have a honeypot; this
 * adds a per-IP limit so a script that skips the honeypot cannot flood the tables or the confirmation email.
 *
 * Kept in memory on purpose: it is a basic brake, not a security boundary, and it adds no database write to a public form. With
 * several backend instances each one counts on its own. `app.set("trust proxy", 1)` makes req.ip the real client address.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 8;

const hits = new Map(); // `${scope}:${ip}` -> { count, resetAt }

function sweep(now) {
  for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
}

export function publicFormThrottle(scope, { max = MAX_PER_WINDOW, windowMs = WINDOW_MS } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10000) sweep(now);

    const key = `${scope}:${req.ip}`;
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (entry.count >= max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ status: 'error', message: 'Too many requests. Please try again later.' });
    }
    entry.count += 1;
    return next();
  };
}
