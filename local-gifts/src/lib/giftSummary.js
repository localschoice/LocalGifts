/** W05 `{amount}`: EUR by locale, NL €25,00 / EN €25.00. Formatted by hand because Intl puts a space after the euro sign in nl-NL. */
export function giftAmountLabel(cents, locale) {
  const amount = (Number(cents || 0) / 100).toFixed(2);
  return `€${locale === 'nl' ? amount.replace('.', ',') : amount}`;
}

/** Face value for a Value Gift, selling price for an Offer: never the subscription price. */
export function giftSummaryAmount(gift, locale) {
  return giftAmountLabel(gift?.type === 'value' ? gift?.value_cents : gift?.price_cents, locale);
}

/** Business-entered title in the account language, falling back to the other one rather than to nothing. */
export function giftSummaryName(gift, locale) {
  return (locale === 'nl' ? gift?.title_nl || gift?.title_en : gift?.title_en || gift?.title_nl) ?? '';
}
