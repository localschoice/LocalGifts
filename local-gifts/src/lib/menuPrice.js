// EUR prices are stored as integer cents. These two convert to and from what a merchant types and reads, in the Dutch style ("12,50").

/** "12,50", "12.50", "12" -> 1250. Returns null when empty, NaN when it is not a valid price. */
export function parseEuroToCents(input) {
  const text = String(input ?? '').trim().replace(/^€\s*/, '');
  if (!text) return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(text)) return NaN;
  const [euros, cents = ''] = text.replace(',', '.').split('.');
  return Number(euros) * 100 + Number(cents.padEnd(2, '0'));
}

export function centsToInput(cents) {
  if (cents == null) return '';
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

/** "€ 12,50", as on the mockups, in both languages. */
export function formatMenuPrice(cents) {
  return `€ ${centsToInput(cents)}`;
}
