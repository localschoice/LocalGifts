/**
 * Voucher Strategy 1.0, spec section 3: admin mirror of BACKEND/constants/voucher.js:resolveVoucherTheme. Separate apps cannot share an
 * import, so BACKEND/__tests__ checks this file against the backend resolver. Integer euro cents only. The argument is always the verified
 * reference value (t.w.v.) or the Value denomination, never the sale price.
 */
export const VOUCHER_THEME = { GREEN: "green", BLUE: "blue", YELLOW: "yellow", BURGUNDY: "burgundy", IVORY: "ivory" };

export function resolveVoucherTheme(cents) {
  if (!Number.isInteger(cents) || cents <= 0) return null;
  if (cents < 2000) return VOUCHER_THEME.GREEN;
  if (cents < 4500) return VOUCHER_THEME.BLUE;
  if (cents < 7000) return VOUCHER_THEME.YELLOW;
  if (cents < 9500) return VOUCHER_THEME.BURGUNDY;
  return VOUCHER_THEME.IVORY;
}

export const VOUCHER_THEME_LABEL = { green: "Green", blue: "Blue", yellow: "Yellow", burgundy: "Burgundy", ivory: "Ivory white" };
export const VOUCHER_THEME_SWATCH = { green: "#0f5a43", blue: "#0b3a78", yellow: "#a06a10", burgundy: "#72182b", ivory: "#e6dfd2" };

/**
 * Whether an Offer may be approved. Mirrors the server gate (the server stays authoritative); `reason` is shown beside the disabled Approve
 * button. Value Gifts never reach this: they have no t.w.v.
 */
export function offerReferenceState(gift) {
  const cents = gift?.reference_value_cents ?? null;
  if (cents == null) return { ok: false, code: "missing", reason: "This Offer has no t.w.v. yet. Enter and verify it before you approve." };
  if (!Number.isInteger(cents) || cents <= 0 || (gift?.price_cents != null && cents < gift.price_cents)) {
    return { ok: false, code: "invalid", reason: "The t.w.v. is invalid: it cannot be below the sale price. Correct it before you approve." };
  }
  if (!gift?.reference_value_verified_at) return { ok: false, code: "unverified", reason: "The t.w.v. has not been verified yet. Verify it before you approve." };
  return { ok: true, code: "verified", reason: null };
}

/** "79", "79,00" or "79.5" -> integer cents, or null when it is not a positive amount with at most two decimals. */
export function parseEuroToCents(input) {
  const text = String(input ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** Message for a failed Approve: the server's own text, or a readable one if the t.w.v. gate answered with just its code. */
export function approveErrorMessage(err, fallback) {
  if (err?.data?.error === "reference_value_unverified") return err.data.message ?? "This Offer's t.w.v. is missing or unverified. Verify it before you approve.";
  return err?.data?.message ?? err?.message ?? fallback;
}
