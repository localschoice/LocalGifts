// Gift links carry a secret token, and the account/checkout/business areas are personal: none of them may be crawled.
// The same paths also get an X-Robots-Tag: noindex header (NOINDEX_SOURCES in next.config.mjs). Keep both lists in sync.
const PRIVATE_PATHS = ['/gifts/', '/my-gifts', '/given', '/checkout/', '/profile', '/business/', '/wishlist/', '/favorites', '/invites', '/selected/'];
// Invite V2 (1 Dec 2026): /invite/<token> is NOT disallowed here on purpose - link-preview crawlers (WhatsApp / Facebook) honour robots.txt
// and would then show no card preview. It is kept out of search engines by its X-Robots-Tag + robots meta (noindex) instead.

export default function robots() {
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
  };
}
