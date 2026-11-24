/**
 * lib/iban.js
 *
 * The ONE shared IBAN checksum validator for the business app's frontend —
 * used by both the onboarding Payout-details step
 * (activation/payout-details/page.js) and the Business Settings payout
 * page (more/payouts/page.js), which used to have NO real IBAN validation
 * at all (only a "is it non-empty" check), letting a random string through
 * client-side even though the backend (BACKEND/lib/iban.js) already
 * rejects it — a real, confusing gap: no client-side feedback at all on
 * one of the two places a business can enter payout details, direct user
 * report.
 *
 * Same real mod-97 checksum (ISO 7064 MOD97-10) as BACKEND/lib/iban.js —
 * duplicated ONCE, deliberately, across the frontend/backend boundary
 * (two separate Node projects, not worth a shared package for ~15 lines of
 * arithmetic) but never a second time within this same frontend app. The
 * backend is still the authoritative check either way.
 */
export function isValidIban(raw) {
  const iban = (raw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (ch) => (ch.charCodeAt(0) - 55).toString());
  let remainder = numeric;
  while (remainder.length > 2) {
    const chunk = remainder.slice(0, 9);
    remainder = (parseInt(chunk, 10) % 97).toString() + remainder.slice(chunk.length);
  }
  return parseInt(remainder, 10) % 97 === 1;
}
