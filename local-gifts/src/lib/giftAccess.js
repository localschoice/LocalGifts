/**
 * Gift security (7 Dec 2026): the device session of a shared Gift, after the recipient entered the correct Receipt code. Kept in this
 * browser's storage per Gift link (it survives a refresh, closing the browser and signing in / up) and sent with every request for that
 * Gift link as the X-Gift-Access header (services/customerApi.ts). The server checks it on every request and decides; the stored expiry
 * only spares a request that would fail anyway. Never holds the code itself.
 */
const KEY = (secureToken) => `lg-gift-access:${secureToken}`;
export const GIFT_ACCESS_HEADER = 'X-Gift-Access';
const REVEAL_TOKEN_RE = /^\/api\/lg\/reveal\/([0-9a-f]{64})(?:\/|$)/;

export function readGiftAccess(secureToken) {
  if (typeof window === 'undefined' || !secureToken) return null;
  try {
    const stored = JSON.parse(window.localStorage.getItem(KEY(secureToken)) ?? 'null');
    if (!stored?.token) return null;
    if (stored.expires_at && new Date(stored.expires_at).getTime() <= Date.now()) {
      window.localStorage.removeItem(KEY(secureToken));
      return null;
    }
    return stored;
  } catch {
    return null; // storage unavailable (private mode): the code is simply asked again
  }
}

export function saveGiftAccess(secureToken, { access_token: token, expires_at: expiresAt }) {
  if (typeof window === 'undefined' || !secureToken || !token) return;
  try { window.localStorage.setItem(KEY(secureToken), JSON.stringify({ token, expires_at: expiresAt ?? null })); } catch { /* asked again next visit */ }
}

export function clearGiftAccess(secureToken) {
  if (typeof window === 'undefined' || !secureToken) return;
  try { window.localStorage.removeItem(KEY(secureToken)); } catch { /* nothing stored */ }
}

/** The header for a request to /api/lg/reveal/<token>[/...], when this device holds a session for that Gift. */
export function giftAccessHeaderFor(url) {
  const match = REVEAL_TOKEN_RE.exec(String(url ?? '').split('?')[0]);
  const stored = match ? readGiftAccess(match[1]) : null;
  return stored ? stored.token : null;
}
