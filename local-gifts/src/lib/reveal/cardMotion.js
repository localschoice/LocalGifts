/**
 * Gift Reveal V16, physical slides 1-2: envelope -> the same card -> typed front -> turn -> typed personal message (client pack
 * "Gift Reveal 2.0 V16", 17 Nov 2026, D01/D02; the V16 MP4 runs envelope-to-card in ~4 s and front typing + hold in ~6 s).
 * Pure numbers and functions only, so the timing can be tested without a browser.
 */
export const CARD_TIMING = Object.freeze({
  closedMs: 1100, // the closed envelope is visible before anything moves
  flapMs: 700, // the flap opens in one movement
  riseMs: 1000, // the card slides up out of the envelope
  envelopeAwayMs: 400, // the empty envelope falls away (the card holds still above it)
  settleMs: 700, // the same card settles into its reading position
  frontHoldMs: 2000, // the typed front stays readable for ~2 s before the card turns on its own
  flipMs: 900, // one natural turn of the same card
});

/** Typing speed: fast enough that a long message never takes more than ~6 s, slow enough to read as handwriting appearing. */
export function msPerChar(length, { maxTotalMs = 6000, min = 14, max = 45 } = {}) {
  if (!length) return max;
  return Math.min(max, Math.max(min, Math.floor(maxTotalMs / length)));
}

/** Time from the first frame until the card stands in its reading position (front typing starts then). */
export function envelopeToCardMs(t = CARD_TIMING) {
  return t.closedMs + t.flapMs + t.riseMs + t.envelopeAwayMs + t.settleMs;
}
