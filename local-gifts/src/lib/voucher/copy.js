/** Card wording. A card is rendered in the customer app, the business app and off-screen for export, so it reads the shared W05 dictionary directly instead of depending on one of the two localization providers. */
import w05, { fill } from '@/lib/i18n/w05';

export function voucherCopy(locale) {
  const dict = w05[locale === 'en' ? 'en' : 'nl'];
  return (key, vars) => fill(dict[`w05.${key}`] ?? key, vars);
}
