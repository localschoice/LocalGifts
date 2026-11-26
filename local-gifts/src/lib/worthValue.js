/**
 * Gift Page V2 (client pack 25 Nov 2026), platform-wide rule: "t.w.v. / Worth" is shown only when the VERIFIED regular value is higher than
 * the selling price. Equal, lower or unverified = not shown (and no empty space left for it). The stored value and the voucher colour rules
 * are not touched by this; it only decides whether the line is printed.
 *
 * @param {object} args
 * @param {number|null|undefined} args.referenceCents  the regular value (gifts.reference_value_cents)
 * @param {number|null|undefined} args.priceCents      the selling price; unknown (null/undefined) = no comparison possible
 * @param {boolean|undefined} args.verified            false = explicitly unverified; undefined = already filtered by the server
 * @returns {number|null} the value to print, or null
 */
export function worthCents({ referenceCents, priceCents, verified }) {
  if (!Number.isInteger(referenceCents) || referenceCents <= 0) return null;
  if (verified === false) return null;
  if (Number.isInteger(priceCents) && referenceCents <= priceCents) return null;
  return referenceCents;
}

/** A public / business Gift row: `reference_value_verified_at` present = the verification stamp itself; absent = the public payload, which
 * only carries a verified value (BACKEND lg.public.service.js getPublishedGiftById). */
export function giftWorthCents(gift) {
  if (!gift || gift.type !== 'offer') return null;
  const verified = Object.prototype.hasOwnProperty.call(gift, 'reference_value_verified_at') ? !!gift.reference_value_verified_at : undefined;
  return worthCents({ referenceCents: gift.reference_value_cents, priceCents: gift.price_cents, verified });
}
