/**
 * lib/phone.js
 *
 * Client doc "LG - Review" point 8 ("Phone Number Format") — the ONE shared
 * phone formatter for every phone input in this app: the business profile
 * page's own "Phone" field (more/profile/page.js) and the business sign-up
 * form's "Phone" field (sign-up/page.js). Direct instruction: display/
 * placeholder use "00" as the international prefix, not "+" (e.g.
 * "0031 20 123 4567"), both a typed "+31..." and a typed "0031..." must be
 * accepted without a validation error, and spaces should insert themselves
 * automatically as the merchant types, not be left to type manually.
 *
 * There is deliberately no attempt at telecom-grade, per-country-correct
 * grouping here (that would need a real phone-number library and a country
 * picker, neither of which exists in this app) — this is a pragmatic,
 * NL-shaped grouping (matching the client's own "0031 20 123 4567" example
 * exactly: 00+cc / area / 3 / 4) applied generically to whatever the
 * merchant types, international or local. Storage/validation is untouched
 * by this file on purpose — no phone-format validation exists anywhere in
 * this stack (checked directly before writing this), so there was nothing
 * for a "+"-typed number to be rejected BY; this only fixes what's
 * DISPLAYED and normalizes what's SAVED, so a `+31...` entered anywhere
 * still visually renders and is stored the same, consistent way as a
 * `0031...` entry, rather than the two forms silently drifting apart.
 */

// Grouping lengths (in digits, left to right) for each real shape this can
// take. Numbers longer than the pattern keep their extra digits attached to
// the final group rather than being dropped; shorter numbers simply stop
// wherever they run out — both cases are just "still typing," not an error.
const GROUPS_INTERNATIONAL = [4, 2, 3, 4]; // "0031" "20" "123" "4567"
const GROUPS_LOCAL = [3, 3, 4]; // "020" "123" "4567"
const GROUPS_GENERIC = [3, 3, 4]; // no recognizable prefix — group in the same rhythm anyway

function groupDigits(digits, groupLengths) {
  const parts = [];
  let i = 0;
  for (const len of groupLengths) {
    if (i >= digits.length) break;
    parts.push(digits.slice(i, i + len));
    i += len;
  }
  if (i < digits.length) parts.push(digits.slice(i));
  return parts.join(' ');
}

/**
 * Normalizes a leading "+" to "00" (the client's required display
 * convention) and strips everything but digits, keeping the numeric value
 * itself completely unchanged either way.
 *
 * @param {string} raw
 * @returns {string} digits only, with any leading "+" already turned into "00"
 */
export function normalizePhoneDigits(raw) {
  if (!raw) return '';
  const withZeros = raw.trim().startsWith('+') ? `00${raw.trim().slice(1)}` : raw;
  return withZeros.replace(/\D/g, '');
}

/**
 * Formats a phone number for display/typing — call this from an input's
 * onChange with the raw field value; it both accepts a typed "+" (converting
 * it to "00") and auto-inserts the grouping spaces as digits accumulate.
 *
 * @param {string} raw - the input's current raw value (may already contain
 *   spaces from a previous call — re-grouped from scratch each time, which
 *   is what makes correcting a digit mid-number re-flow the spaces correctly
 *   rather than leaving stale gaps behind).
 * @returns {string}
 */
export function formatPhoneInput(raw) {
  const digits = normalizePhoneDigits(raw);
  if (!digits) return '';
  if (digits.startsWith('00')) return groupDigits(digits, GROUPS_INTERNATIONAL);
  if (digits.startsWith('0')) return groupDigits(digits, GROUPS_LOCAL);
  return groupDigits(digits, GROUPS_GENERIC);
}
