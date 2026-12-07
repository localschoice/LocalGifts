/**
 * Store Page Social & Website Links V1.1 (client 7 Dec 2026): the one server-side source for a business's Instagram / Facebook /
 * Website links and the Google Maps fallback. The Store Page shows the resolved list twice (the quick-info tile and "Meer over deze
 * zaak" below Contact), so both placements read `store_links` from the API and never decide anything themselves.
 *
 * Storage reuses existing columns: `locations.website` (#42) and `locations.social_links` jsonb (migration 092, { instagram, facebook }).
 * Mirrored in local-gifts/src/lib/storeLinks.js so the business form shows the same result before saving.
 */
import { normalizeWebsite } from './websiteUrl.js';

export const SOCIAL_KINDS = ['instagram', 'facebook'];
const MAX_URL_LENGTH = 500;

// Only the platforms' own web domains; a look-alike ("instagram.com.evil.nl", "notfacebook.com") is refused.
const SOCIAL_HOSTS = {
  instagram: ['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am', 'www.instagr.am'],
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'business.facebook.com', 'nl-nl.facebook.com', 'fb.com', 'www.fb.com', 'fb.me'],
};

// Google's own place page hosts (googleMapsUri from the Places API, or the documented place-ID search URL).
const MAPS_HOSTS = ['www.google.com', 'google.com', 'maps.google.com', 'www.google.nl', 'google.nl', 'maps.app.goo.gl', 'goo.gl'];

/**
 * One Instagram or Facebook address as typed ("instagram.com/zaak", "http://www.facebook.com/zaak/", "@zaak" for Instagram) becomes one
 * clean https:// URL on the platform's own domain that points at a page (not the platform's home page). Empty = no link (valid).
 * @returns {{ value: string|null } | { error: 'invalid_instagram'|'invalid_facebook' }}
 */
export function normalizeSocialLink(kind, raw) {
  const error = { error: `invalid_${kind}` };
  if (!SOCIAL_HOSTS[kind]) return error;
  let text = String(raw ?? '').trim();
  if (!text) return { value: null };
  if (text.length > MAX_URL_LENGTH || /\s/.test(text)) return error;
  // "@zaak" is how Instagram handles are written
  if (kind === 'instagram' && /^@[a-z0-9._]{1,30}$/i.test(text)) text = `instagram.com/${text.slice(1)}`;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  if (hasScheme && !/^https?:\/\//i.test(text)) return error;
  let url;
  try { url = new URL(hasScheme ? text : `https://${text.replace(/^\/+/, '')}`); } catch { return error; }
  if (url.username || url.password || url.port) return error;
  const host = url.hostname.toLowerCase();
  if (!SOCIAL_HOSTS[kind].includes(host)) return error;
  // the platform's home page is not this business's page
  const path = url.pathname.replace(/\/+$/, '');
  if (!path && !(kind === 'facebook' && url.searchParams.get('id'))) return error;
  url.protocol = 'https:';
  url.hash = '';
  const out = url.toString();
  return { value: url.pathname.endsWith('/') && !url.search ? out.replace(/\/+$/, '') : out };
}

/**
 * The `social_links` object a business or Admin sends: instagram / facebook normalised, an invalid one refused with its own error,
 * an empty one removed. Other keys an older editor kept (tiktok) stay only when they are a clean https:// address.
 * @returns {{ value: object } | { errors: object }}
 */
export function sanitizeSocialLinks(input) {
  if (input == null) return { value: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return { errors: { social_links: 'invalid_social_links' } };
  const value = {};
  const errors = {};
  for (const kind of SOCIAL_KINDS) {
    const result = normalizeSocialLink(kind, input[kind]);
    if (result.error) errors[kind] = result.error;
    else if (result.value) value[kind] = result.value;
  }
  if (input.tiktok) {
    const tiktok = normalizeHttpsUrl(input.tiktok);
    if (tiktok && /(^|\.)tiktok\.com$/.test(new URL(tiktok).hostname)) value.tiktok = tiktok;
  }
  return Object.keys(errors).length ? { errors } : { value };
}

/** A stored website as a safe https:// link (normalizeWebsite upgrades an older http:// address), else null. */
export function normalizeHttpsUrl(raw) {
  return normalizeWebsite(raw).value ?? null;
}

/**
 * The business's own Google Maps place page, only from a listing the Store Page already uses (an automatic clear match or an
 * Admin-approved link, services/googlePlaceLinks.service.js). Google's own googleMapsUri when it is on a Google host, else the documented
 * place-ID URL. Never a generic Maps home page, never a search on the name alone.
 */
export function mapsPlaceUrl({ placeId, googleMapsUri, name } = {}) {
  if (googleMapsUri) {
    try {
      const url = new URL(googleMapsUri);
      if (url.protocol === 'https:' && MAPS_HOSTS.includes(url.hostname.toLowerCase()) && (url.pathname.length > 1 || url.search)) return url.toString();
    } catch { /* fall through to the place id */ }
  }
  const id = String(placeId ?? '').trim();
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(name ?? '').trim() || 'Google Maps')}&query_place_id=${encodeURIComponent(id)}`;
}

/**
 * The links both Store Page placements show, in the fixed order Instagram, Facebook, Website. Without any of them the business's own
 * Google Maps place page (kind 'maps', label "Google Maps"); without that an empty list (the page then keeps the category tile and hides
 * "Meer over deze zaak"). Stored values are checked again here, so a value saved before validation existed can never become a link.
 * @returns {{ items: Array<{ kind: 'instagram'|'facebook'|'website'|'maps', url: string }>, fallback: boolean }}
 */
export function resolveStoreLinks({ website, social_links: socialLinks, maps } = {}) {
  const social = socialLinks && typeof socialLinks === 'object' && !Array.isArray(socialLinks) ? socialLinks : {};
  const items = [];
  for (const kind of SOCIAL_KINDS) {
    const { value } = normalizeSocialLink(kind, social[kind]);
    if (value) items.push({ kind, url: value });
  }
  const site = normalizeHttpsUrl(website);
  if (site) items.push({ kind: 'website', url: site });
  if (items.length) return { items, fallback: false };
  const mapsUrl = maps ? mapsPlaceUrl(maps) : null;
  return mapsUrl ? { items: [{ kind: 'maps', url: mapsUrl }], fallback: true } : { items: [], fallback: false };
}
