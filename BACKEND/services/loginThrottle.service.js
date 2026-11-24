/**
 * services/loginThrottle.service.js
 *
 * Brute-force protection for password logins (admin and customer), stored in the same `verification_rate_limits` table the Redeem PIN
 * check uses (migration 124), so it holds across every serverless instance - an in-memory counter would reset on each cold start
 * and count per instance.
 *
 * Two buckets per attempt:
 *  - per account (email): 5 free wrong passwords, then 30 s, 60 s, ... capped at 15 min. A correct password clears it.
 *  - per IP address: 20 free wrong passwords (one office or one NAT can hold many people), same backoff. Never cleared by a success,
 *    so one attacker cannot reset it by logging into their own account.
 *
 * Fails open: if the table cannot be read or written, the login proceeds and the error is logged. Locking every admin out because
 * the counter is unreachable would be worse than a brief window without the brake.
 */
import { checkRateLimit, recordFailure, recordSuccess } from './rateLimit.service.js';

const ACCOUNT_OPTS = { freeAttempts: 5, baseCooldownSeconds: 30, maxCooldownSeconds: 15 * 60 };
const IP_OPTS = { freeAttempts: 20, baseCooldownSeconds: 30, maxCooldownSeconds: 15 * 60 };

function scopes(kind, email, ip) {
  return {
    account: `login:${kind}:email:${String(email || '').trim().toLowerCase()}`,
    ip: `login:${kind}:ip:${ip || 'unknown'}`,
  };
}

/** @returns {Promise<{ locked: boolean, retryAfterSeconds: number }>} */
export async function checkLogin(kind, email, ip) {
  const s = scopes(kind, email, ip);
  try {
    const [a, b] = await Promise.all([checkRateLimit(s.account), checkRateLimit(s.ip)]);
    if (a.locked || b.locked) return { locked: true, retryAfterSeconds: Math.max(a.retryAfterSeconds, b.retryAfterSeconds) };
  } catch (err) {
    console.error('[loginThrottle] check failed, allowing attempt:', err.message);
  }
  return { locked: false, retryAfterSeconds: 0 };
}

export async function recordLoginFailure(kind, email, ip) {
  const s = scopes(kind, email, ip);
  try {
    await Promise.all([recordFailure(s.account, ACCOUNT_OPTS), recordFailure(s.ip, IP_OPTS)]);
  } catch (err) {
    console.error('[loginThrottle] could not record failure:', err.message);
  }
}

export async function recordLoginSuccess(kind, email) {
  try {
    await recordSuccess(scopes(kind, email, null).account);
  } catch (err) {
    console.error('[loginThrottle] could not clear account counter:', err.message);
  }
}

export function sendLocked(res, retryAfterSeconds, body) {
  res.set('Retry-After', String(retryAfterSeconds));
  return res.status(429).json(body);
}
