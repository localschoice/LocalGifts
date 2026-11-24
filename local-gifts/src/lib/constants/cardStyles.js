/**
 * UXUI pack §10 ("Card experience") — direct user request, built for real
 * with client-supplied art (all 6 images, public/revel/):
 *
 *   "There are exactly 3 card styles: Classic · Congratulations · Romantic.
 *    Do not add Modern. The customer does not manually select a card
 *    style. The card style is selected automatically based on the chosen
 *    occasion. If an occasion has no specific visual mapping, use Classic
 *    as fallback. All three card styles use the same functional flow and
 *    data. Only the visual treatment and animation change."
 *
 * The occasion→style mapping itself isn't given anywhere in the pack as an
 * explicit table — this is a reasonable, disclosed interpretation of the
 * pack's own one-line style descriptions (page 13 of the pack: Classic
 * "Neutral / timeless," Congratulations "Celebration," Romantic
 * "Warm / personal"), not a client-confirmed table. Easy to change in one
 * place if the client gives a different mapping later.
 */
export const CARD_STYLE = {
  CLASSIC: 'classic',
  CONGRATULATIONS: 'congratulations',
  ROMANTIC: 'romantic',
};

// Matches OCCASION_OPTIONS' real `value` strings exactly
// (components/checkout/PersonaliseScreen.jsx) — these are the only values
// `gift_instances.occasion` is ever actually set to.
const OCCASION_TO_CARD_STYLE = {
  'Birthday': CARD_STYLE.CONGRATULATIONS,
  'Congratulations': CARD_STYLE.CONGRATULATIONS,
  'Get well': CARD_STYLE.ROMANTIC,
  'Thank you': CARD_STYLE.CLASSIC,
  'Just because': CARD_STYLE.CLASSIC,
  'Other occasion': CARD_STYLE.CLASSIC,
};

export function resolveCardStyle(occasion) {
  return OCCASION_TO_CARD_STYLE[occasion] ?? CARD_STYLE.CLASSIC;
}

// Natural pixel sizes of each style's own closed/open art pair — all three
// were generated to match the original Classic pair's real dimensions
// (RevealScreen.jsx's own CLOSED_ART/OPEN_ART), both genuinely text-free so
// sender/recipient/message copy renders on top as real text, never baked
// into the artwork.
export const CARD_STYLE_ART = {
  [CARD_STYLE.CLASSIC]: { closed: '/revel/revel-closed.png', open: '/revel/revel-open.png' },
  [CARD_STYLE.CONGRATULATIONS]: { closed: '/revel/cong-revel-closed.png', open: '/revel/cong-revel-open.png' },
  [CARD_STYLE.ROMANTIC]: { closed: '/revel/romentic-revel-closed.png', open: '/revel/romentic-revel-open.png' },
};

// The unwrap-moment confetti burst (RevealScreen.jsx:GiftArt) — matches
// each style's own ribbon/confetti palette rather than firing the same red
// burst regardless of style once the art itself is already themed.
export const CARD_STYLE_CONFETTI_COLORS = {
  [CARD_STYLE.CLASSIC]: ['#D4273A', '#F4E9DD', '#241611'],
  [CARD_STYLE.CONGRATULATIONS]: ['#D4273A', '#E8B84B', '#2E6FDB', '#F08A3C'],
  [CARD_STYLE.ROMANTIC]: ['#E8A3B3', '#F4D9DF', '#C9607A'],
};
