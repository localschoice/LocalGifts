/**
 * Give 2.0 (R2) - the five budget bands as exact integer cents. ONE source of truth for the new journey.
 * `maxCents: null` = no upper limit. "Maakt niet uit" = min 1, unlimited (never 0 - a free gift is not a thing).
 */
export const GIVE3_BUDGET_BANDS = [
  { key: 'up_to_25', minCents: 1, maxCents: 2500, nl: 'Tot €25', en: 'Up to €25' },
  { key: '25_50', minCents: 2501, maxCents: 5000, nl: '€25 - €50', en: '€25-€50' },
  { key: '50_100', minCents: 5001, maxCents: 10000, nl: '€50 - €100', en: '€50-€100' },
  { key: '100_plus', minCents: 10001, maxCents: null, nl: '€100+', en: '€100+' },
  { key: 'any', minCents: 1, maxCents: null, nl: 'Alles', en: 'Any' },
];

/** The `{minCents,maxCents,bandKey}` value stored for a band key, or null for an unknown key. */
export function budgetForBand(bandKey) {
  const b = GIVE3_BUDGET_BANDS.find((x) => x.key === bandKey);
  return b ? { minCents: b.minCents, maxCents: b.maxCents, bandKey: b.key } : null;
}

/** Validates a stored budget object (shape + exact cents of its band). Anything else -> null. */
export function normalizeBudget(budget) {
  if (!budget || typeof budget !== 'object') return null;
  const expected = budgetForBand(budget.bandKey);
  if (!expected) return null;
  return expected.minCents === budget.minCents && expected.maxCents === budget.maxCents ? expected : null;
}

/** Human label for a stored budget, by locale. */
export function budgetLabel(budget, locale) {
  const b = GIVE3_BUDGET_BANDS.find((x) => x.key === budget?.bandKey);
  return b ? (locale === 'nl' ? b.nl : b.en) : null;
}
