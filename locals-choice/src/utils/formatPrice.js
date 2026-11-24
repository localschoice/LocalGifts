// Renders a euro amount the way the Business OS menu design expects — "€ 3,60",
// space after the symbol, comma decimal — regardless of active app locale.
export function formatPrice(amount) {
  const n = Number(amount) || 0;
  return `€ ${n.toFixed(2).replace('.', ',')}`;
}
