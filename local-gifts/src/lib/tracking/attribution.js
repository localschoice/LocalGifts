/**
 * First-touch campaign source: UTM parameters, a QR marker (`?qr=` or utm_medium=qr), the referring site and the landing page,
 * captured once per visit. Kept in memory; written to localStorage (so it survives until a later purchase) only after the visitor
 * consented to analytics or marketing, and removed again when both are withdrawn.
 */
import { sanitizePath } from './sanitize';

const STORAGE_KEY = 'lg_first_touch_v1';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const clip = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);

let memory = null;
let fbclid = null;

function readStored() {
  try { return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
}

/** Idempotent: the first call in a page session records the landing; an earlier stored first touch always wins. */
export function captureLanding() {
  if (typeof window === 'undefined' || memory) return;
  const params = new URLSearchParams(window.location.search);
  fbclid = clip(params.get('fbclid'));
  const stored = readStored();
  if (stored && typeof stored === 'object') { memory = stored; return; }
  const touch = { landing_path: sanitizePath(window.location.pathname), captured_at: new Date().toISOString() };
  for (const key of UTM_KEYS) {
    const value = clip(params.get(key));
    if (value) touch[key] = value;
  }
  const qr = clip(params.get('qr')) ?? (touch.utm_medium?.toLowerCase() === 'qr' ? (touch.utm_source ?? 'qr') : null);
  if (qr) touch.qr = qr;
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.origin !== window.location.origin) touch.referrer_host = ref.hostname;
  } catch { /* no referrer */ }
  memory = touch;
}

export function persistAttribution() {
  if (!memory) return;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory)); } catch { /* memory only */ }
}

export function clearStoredAttribution() {
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* nothing stored */ }
}

/** { utm_*, qr, referrer_host, landing_path } of the first touch, or {} before captureLanding ran. */
export function getAttribution() {
  if (!memory) return {};
  const out = {};
  for (const key of [...UTM_KEYS, 'qr', 'referrer_host', 'landing_path']) if (memory[key]) out[key] = memory[key];
  return out;
}

export const getFbclid = () => fbclid;
