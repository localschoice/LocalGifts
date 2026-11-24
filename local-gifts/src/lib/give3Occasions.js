/**
 * Give 2.0 / GMC R2 - Entry E (direct occasion): maps a calendar moment (a holiday or a personal date, by its name) to the key of
 * the matching OCCASION option of the new taxonomy (give3_options kind 'occasion'), so "Kerst" opens Give with Kerst prefilled inside
 * Met wie?. Only moments that clearly name one of the approved occasions are mapped; anything else returns null and keeps its
 * existing behaviour (no occasion is ever guessed). The occasion keys themselves are validated against the live taxonomy by the
 * journey (an unknown or deactivated key is ignored).
 */
const RULES = [
  ['christmas', /kerst|christmas|xmas/i],
  ['valentines', /valentijn|valentine/i],
  ['mothers_day', /moederdag|mother'?s day/i],
  ['fathers_day', /vaderdag|father'?s day/i],
  ['anniversary', /jubileum|anniversary|huwelijksdag/i],
  ['birthday', /verjaardag|birthday|jarig/i],
  ['new_start', /nieuwjaar|new year/i],
];

export function occasionKeyForMoment(moment) {
  const text = `${moment?.name_en ?? ''} ${moment?.name_nl ?? ''}`;
  return RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}
