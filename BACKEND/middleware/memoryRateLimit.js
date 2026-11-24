/**
 * Small in-memory per-IP brake for public endpoints that call a paid API (Google Places). Per serverless instance, so it is a cost brake
 * against a script hammering the endpoint, not an exact global quota. Over the limit: 429.
 */
export function memoryRateLimit({ windowMs = 10 * 60 * 1000, max = 150 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = (req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || now - entry.start > windowMs) {
      hits.set(ip, { start: now, count: 1 });
      if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
      return next();
    }
    entry.count += 1;
    if (entry.count > max) return res.status(429).json({ status: 'error', error: 'too_many_requests' });
    return next();
  };
}
