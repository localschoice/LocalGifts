/**
 * A real, unplanned schema gap found while building this task (not one of
 * the brief's own two flagged Findings — a third one, found during
 * implementation): spec §6.3's Offer "Details"/"Rules" steps require
 * `for: <N> people` and `reservation_required: boolean`, but NEITHER field
 * exists anywhere on the real `gifts` table — confirmed exhaustively
 * against the live schema (every column checked), not assumed from the
 * service file's SELECT list alone.
 *
 * No safe place to persist these two fields exists: `offer_conditions_nl`/
 * `offer_conditions_en` is the only free-text slot left on a Gift
 * template, but it's genuinely CUSTOMER-FACING (confirmed: read directly
 * by `services/lg.public.service.js` and `services/lg.reveal.service.js`
 * for the Discover page and the gift-reveal page) — stuffing a hidden
 * machine-parseable marker into it risks a real customer seeing garbled
 * text if this app's encoding and the customer-facing app's rendering
 * ever drift.
 *
 * Resolution (a stopgap, not a real fix — logged in
 * docs/KNOWN_ISSUES.md as a new entry recommending a proper migration,
 * e.g. `people_count integer` / `reservation_required boolean` columns):
 * prepend a short, genuinely human-readable sentence to
 * offer_conditions_nl/en ("For 2 people. Reservation required.") — this is
 * real, useful information for a customer to see as part of a gift's
 * conditions, not hidden data, so nothing "leaks" in the sense of showing
 * something that shouldn't be visible. The trade-off, stated plainly:
 * round-tripping back into the wizard's separate form fields on Edit is
 * best-effort text parsing (`parseOfferDetails`), not guaranteed — a gift
 * whose offer_conditions text doesn't match the expected sentence shape
 * (e.g. one created directly via the API, or edited by hand) falls back to
 * sensible defaults rather than crashing.
 */

// "For 1 person." as well as "For 2 people." (composeOfferConditions writes both; the old pattern only read "people", so a 1-person
// Surprise lost its count and reservation on edit and got the line twice).
const PREFIX_PATTERN = /^For (\d+) (?:people|person)\.\s*(Reservation required\.)?\s*\n?\n?/i;

/**
 * @param {string} rawText - the merchant's own optional-terms text
 * @param {{ peopleCount: number, reservationRequired: boolean }} details
 * @returns {string}
 */
export function composeOfferConditions(rawText, { peopleCount, reservationRequired }) {
  const prefix = `For ${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}.${
    reservationRequired ? ' Reservation required.' : ''
  }`;
  const rest = (rawText ?? '').trim();
  return rest ? `${prefix}\n\n${rest}` : prefix;
}

/**
 * Best-effort extraction for the Edit flow. Returns `{ peopleCount:
 * number|null, reservationRequired: boolean, restText: string }` — nulls/
 * false/empty-string are safe, sensible defaults when the text doesn't
 * match the expected shape (see doc comment above).
 */
export function parseOfferConditions(text) {
  const value = text ?? '';
  const match = value.match(PREFIX_PATTERN);
  if (!match) {
    return { peopleCount: null, reservationRequired: false, restText: value };
  }
  return {
    peopleCount: Number(match[1]),
    reservationRequired: !!match[2],
    restText: value.slice(match[0].length).trim(),
  };
}

// Gift Page fix (25 Nov 2026): older Gifts (and Gifts written outside the Maker) carry no "For N people." line, but their saved terms can
// still say a reservation is needed ("Reserveren verplicht.", "Reservation required at least 3 days ahead."). A sentence counts when it
// mentions reserving / booking and does not say it is optional, recommended or not needed.
const RESERVATION_WORD = /reserv|\bboek(en|ing)\b|\bbook(ing|ed)?\b/i;
const NOT_REQUIRED = /\b(geen|niet|zonder|optioneel|aanbevolen|aangeraden|mogelijk|kan|no|not|without|optional|recommended|advised|possible|can)\b/i;
export function termsRequireReservation(text) {
  return String(text ?? '')
    .split(/[.;!\n]+/)
    .some((sentence) => RESERVATION_WORD.test(sentence) && !NOT_REQUIRED.test(sentence));
}

/**
 * The Gift's reservation status from its saved conditions (NL + EN): 'required' when the Maker line says so or the saved terms require it;
 * 'none' only when the Maker line is present and says No (the Maker always writes the line for a Surprise); otherwise null = unknown, show
 * nothing. `fromPrefix` tells whether the requirement is only in the Maker line (the terms then need their own "Reservation required." line).
 */
export function reservationStatus(...texts) {
  const parsed = texts.map((t) => parseOfferConditions(t));
  const prefixPresent = parsed.some((p) => p.peopleCount != null);
  const prefixRequired = parsed.some((p) => p.reservationRequired);
  const termsRequired = parsed.some((p) => termsRequireReservation(p.restText));
  if (prefixRequired || termsRequired) return { status: 'required', fromPrefix: prefixRequired && !termsRequired };
  return { status: prefixPresent ? 'none' : null, fromPrefix: false };
}
