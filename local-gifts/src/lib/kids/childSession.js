'use client';

/**
 * LocalGifts for Kids phase 2: the child-mode session on this device.
 * Entering child mode stores an opaque server-issued token (only its hash is kept on the server) and signs the adult out of Supabase
 * locally, so a device in child mode holds no adult credential. Every customer API request then carries X-LG-Child-Session
 * (services/customerApi.ts). Leaving child mode always goes through the parent gate (a full adult sign-in).
 */
export const CHILD_SESSION_KEY = 'lg-kids-child-session';
export const CHILD_SESSION_HEADER = 'X-LG-Child-Session';

const listeners = new Set();

function emit() {
  listeners.forEach((fn) => {
    try { fn(); } catch { /* listener errors never break storage */ }
  });
}

export function readChildSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHILD_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token) return null;
    if (parsed.expires_at && Date.parse(parsed.expires_at) <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getChildSessionToken() {
  return readChildSession()?.token ?? null;
}

export function hasChildSession() {
  return !!getChildSessionToken();
}

/** session = { token, expires_at, child: { id, nickname, avatar_key, age_band } } */
export function writeChildSession(session) {
  if (typeof window === 'undefined' || !session?.token) return false;
  try {
    window.localStorage.setItem(CHILD_SESSION_KEY, JSON.stringify(session));
    emit();
    return true;
  } catch {
    return false;
  }
}

export function clearChildSession() {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem(CHILD_SESSION_KEY); } catch { /* storage blocked */ }
  emit();
}

/** For useSyncExternalStore: also fires when another tab changes the session. */
export function subscribeChildSession(fn) {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key === CHILD_SESSION_KEY) fn(); };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}
