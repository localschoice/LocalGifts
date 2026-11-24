/**
 * Meta Pixel. The script is injected only after MARKETING consent and only when NEXT_PUBLIC_META_PIXEL_ID is set; otherwise it is
 * never requested. Automatic events and history-based page views are off: we fire PageView / ViewContent / InitiateCheckout /
 * CompleteRegistration ourselves, and never on token or account pages (sanitize.js:isPixelBlockedPath).
 */
import { META_PIXEL_ID } from './config';
import { getFbclid } from './attribution';

let loaded = false;
const fbclidSeenAt = Date.now();

export function loadPixel() {
  if (!META_PIXEL_ID || typeof window === 'undefined') return;
  if (loaded) { window.fbq?.('consent', 'grant'); return; }
  loaded = true;
  if (!window.fbq) {
    const fbq = function fbq(...args) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    fbq.disablePushState = true; // no automatic PageView on client-side navigation
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }
  window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
  window.fbq('consent', 'grant');
  window.fbq('init', META_PIXEL_ID);
}

export function revokePixel() {
  if (loaded) window.fbq?.('consent', 'revoke');
  for (const name of ['_fbp', '_fbc']) {
    try { document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`; } catch { /* cookies blocked */ }
  }
}

export function pixelTrack(event, data, eventId) {
  if (!loaded || typeof window === 'undefined' || !window.fbq) return;
  if (eventId) window.fbq('track', event, data ?? {}, { eventID: String(eventId) });
  else window.fbq('track', event, data ?? {});
}

function readCookie(name) {
  try {
    const match = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
    return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
  } catch {
    return null;
  }
}

/** The browser ids Meta's Conversions API matches on (only read with marketing consent, by the caller). */
export function getMetaBrowserIds() {
  const fbp = readCookie('_fbp');
  const fbclid = getFbclid();
  const fbc = readCookie('_fbc') ?? (fbclid ? `fb.1.${fbclidSeenAt}.${fbclid}` : null);
  return { fbp, fbc };
}
