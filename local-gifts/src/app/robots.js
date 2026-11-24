// Gift links carry a secret token, and the account/checkout/business areas are personal: none of them may be crawled.
// The same paths also get an X-Robots-Tag: noindex header (NOINDEX_SOURCES in next.config.mjs). Keep both lists in sync.
const PRIVATE_PATHS = ['/gifts/', '/my-gifts', '/given', '/checkout/', '/profile', '/business/'];

export default function robots() {
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
  };
}
