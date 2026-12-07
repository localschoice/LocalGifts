/**
 * #42 (Task 10, 24 Nov 2026): a business website as typed ("restaurant.nl", "www.restaurant.nl/menu", "http://…") becomes one clean
 * absolute https:// URL; anything that is not a real web address is refused. Empty = no website (valid). Mirrored in
 * local-gifts/src/lib/websiteUrl.js so the form shows the same result before saving.
 * Store Page Social & Website Links V1.1 (7 Dec 2026): store links are HTTPS only, so a typed http:// address is saved as https://.
 * @returns {{ value: string|null } | { error: 'invalid_website' }}
 */
export function normalizeWebsite(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { value: null };
  if (/\s/.test(text)) return { error: 'invalid_website' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
  let url;
  try { url = new URL(withScheme); } catch { return { error: 'invalid_website' }; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'invalid_website' };
  if (url.username || url.password) return { error: 'invalid_website' };
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  const validLabel = (l) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(l) || /^xn--[a-z0-9-]+$/.test(l);
  if (labels.length < 2 || !labels.every(validLabel) || !/^[a-z]{2,63}$|^xn--[a-z0-9-]+$/.test(labels.at(-1))) return { error: 'invalid_website' };
  url.protocol = 'https:';
  const out = url.toString();
  // "https://restaurant.nl/" -> "https://restaurant.nl" when the business typed no path
  return { value: url.pathname === '/' && !url.search && !url.hash ? out.replace(/\/$/, '') : out };
}
