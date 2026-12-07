/**
 * Store Page Social & Website Links V1.1 (client 7 Dec 2026): the Instagram / Facebook check of BACKEND/lib/storeLinks.js, mirrored so the
 * business form shows the same result before saving. The server checks again and is the only source of the links the Store Page shows
 * (`store_links` in the API); the page never resolves links itself.
 */
export const SOCIAL_KINDS = ['instagram', 'facebook'];
const MAX_URL_LENGTH = 500;

const SOCIAL_HOSTS = {
  instagram: ['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am', 'www.instagr.am'],
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'business.facebook.com', 'nl-nl.facebook.com', 'fb.com', 'www.fb.com', 'fb.me'],
};

/** @returns {{ value: string|null } | { error: 'invalid_instagram'|'invalid_facebook' }} */
export function normalizeSocialLink(kind, raw) {
  const error = { error: `invalid_${kind}` };
  if (!SOCIAL_HOSTS[kind]) return error;
  let text = String(raw ?? '').trim();
  if (!text) return { value: null };
  if (text.length > MAX_URL_LENGTH || /\s/.test(text)) return error;
  if (kind === 'instagram' && /^@[a-z0-9._]{1,30}$/i.test(text)) text = `instagram.com/${text.slice(1)}`;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  if (hasScheme && !/^https?:\/\//i.test(text)) return error;
  let url;
  try { url = new URL(hasScheme ? text : `https://${text.replace(/^\/+/, '')}`); } catch { return error; }
  if (url.username || url.password || url.port) return error;
  if (!SOCIAL_HOSTS[kind].includes(url.hostname.toLowerCase())) return error;
  const path = url.pathname.replace(/\/+$/, '');
  if (!path && !(kind === 'facebook' && url.searchParams.get('id'))) return error;
  url.protocol = 'https:';
  url.hash = '';
  const out = url.toString();
  return { value: url.pathname.endsWith('/') && !url.search ? out.replace(/\/+$/, '') : out };
}
