import { GIFT_TYPE } from '@/lib/constants/gifts';

/**
 * Client brief: "Separate default image for each voucher value" — a Value
 * gift (`gifts.type === 'value'`, a plain monetary voucher with no specific
 * product/experience, BACKEND/db/migrations/117_localgifts_core.sql) always
 * shows one of 4 premium, client-supplied images keyed by its `value_cents`
 * (€10/€25/€50/€100 — red/green/purple/black+gold, one shared visual series)
 * — never a merchant-uploaded photo, which doesn't make sense for a generic
 * cash-value voucher the way it does for an Offer (a real experience/product
 * with its own real photo, e.g. "Dinner for Two"). "Apply all standard when
 * it's a Value gift" — this resolver is the single place that rule lives;
 * every screen that renders a gift's image goes through it rather than
 * reading `gift.image_url` directly, so the mapping can't drift between
 * screens or be silently bypassed by whatever a merchant happened to upload
 * before this feature existed.
 */
export const VOUCHER_IMAGES = {
  1000: '/vouchers/10.png',
  2500: '/vouchers/25.png',
  5000: '/vouchers/50.png',
  10000: '/vouchers/100.png',
};

// Direct project-owner request — the merchant wizard's "Flexible" option is
// its own fifth card (replacing the earlier plain checkbox), with its own
// real artwork — same series, same resolver, not a second image system.
export const FLEXIBLE_VOUCHER_IMAGE = '/vouchers/flexible.jpg';

/**
 * "LG - Give image fix" (client PDF, 2026-09-24): Sent Gift (and every other
 * gift-image render site) must show the actual purchased Gift's own artwork
 * — never the Business's own cover/venue photo as a stand-in. Some call
 * sites (RevealScreen.jsx's own `giftImage()`, before this fix) fell back to
 * `location.images[0]` — a real Business cover — whenever a Gift genuinely
 * had no image of its own. `resolveGiftImageUrl` is the one shared resolver
 * every screen already goes through, so the correct fallback (this local
 * asset, not a Business photo) belongs here once, not repeated/reinvented at
 * each call site.
 */
export const DEFAULT_GIFT_IMAGE = '/gift-fallback.png';

// Used when a Value gift's value_cents doesn't match one of the 4 standard
// denominations (a merchant-set custom amount, e.g. €15) — closest standard
// tier by value, never a merchant photo, so it still reads as "part of this
// series" rather than falling back to something generic-looking.
const SORTED_TIERS = Object.keys(VOUCHER_IMAGES).map(Number).sort((a, b) => a - b);

function closestVoucherImage(valueCents) {
  let closest = SORTED_TIERS[0];
  for (const tier of SORTED_TIERS) {
    if (Math.abs(tier - valueCents) < Math.abs(closest - valueCents)) closest = tier;
  }
  return VOUCHER_IMAGES[closest];
}

/**
 * The one function every gift-image render site should call instead of
 * reading `gift.image_url` directly.
 * @param {{ type?: string, value_cents?: number|null, image_url?: string|null }} gift
 * @returns {string|null}
 */
export function resolveGiftImageUrl(gift) {
  if (!gift) return DEFAULT_GIFT_IMAGE;
  if (gift.type === GIFT_TYPE.VALUE) {
    if (gift.is_flexible_value) return FLEXIBLE_VOUCHER_IMAGE;
    const cents = gift.value_cents;
    if (typeof cents === 'number' && cents > 0) {
      return VOUCHER_IMAGES[cents] ?? closestVoucherImage(cents);
    }
    // No value_cents in this context (shouldn't happen for a real Value
    // gift — the DB itself requires it, `gifts_value_type_has_value`) — fall
    // through to whatever image_url is available rather than showing nothing.
  }
  // Never fall back to the Business's own cover/venue photo here — a Gift
  // with no artwork of its own shows the LocalGifts default Gift visual
  // instead (client PDF "LG - Give image fix").
  return gift.image_url || DEFAULT_GIFT_IMAGE;
}
