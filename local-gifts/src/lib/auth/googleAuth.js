/**
 * Google sign-in for LocalGifts. The backend owns the Google hop (GET /api/auth/google); `app=lg` makes it come
 * back to THIS app's /auth/callback (LC keeps its own). What to do once the person is back is remembered here,
 * because the page is left for Google and reloaded on return.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const KEY = 'lg-google-signin';

export function startGoogleSignIn({ next = null, locale = 'en' } = {}) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ next, locale })); } catch { /* private mode: falls back to defaults */ }
  window.location.href = `${API_URL}/api/auth/google?app=lg`;
}

export function readGoogleSignInState() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

export function clearGoogleSignInState() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}

export { API_URL };
