/**
 * lib/iban.js
 *
 * Real IBAN validity check (Critical Blocker #2 — "Require... valid IBAN",
 * not just a non-empty string). Structure (2-letter country code + 2 check
 * digits + up to 30 alphanumeric BBAN chars) + the real mod-97 checksum
 * (ISO 7064 MOD97-10) — the same algorithm every bank/PSP uses to reject a
 * typo'd IBAN before ever attempting a transfer. No external package
 * needed — this is ~15 lines of pure arithmetic.
 */

const IBAN_STRUCTURE_RE = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;

/**
 * @param {string} raw - IBAN, with or without spaces
 * @returns {boolean}
 */
export function isValidIban(raw) {
  if (typeof raw !== 'string') return false;
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!IBAN_STRUCTURE_RE.test(iban)) return false;

  // Move the first 4 characters to the end, then convert every letter to
  // its numeric value (A=10 ... Z=35) — the standard ISO 7064 rearrangement.
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (ch) => (ch.charCodeAt(0) - 55).toString());

  // mod 97 on a string this long overflows a normal JS number — reduce it
  // in chunks, carrying the remainder forward (the standard technique).
  let remainder = numeric;
  while (remainder.length > 2) {
    const chunk = remainder.slice(0, 9);
    remainder = (parseInt(chunk, 10) % 97).toString() + remainder.slice(chunk.length);
  }
  return parseInt(remainder, 10) % 97 === 1;
}
