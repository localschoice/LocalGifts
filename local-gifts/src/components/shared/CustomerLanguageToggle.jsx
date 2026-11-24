'use client';

import { useLocalization } from '@/providers/LocalizationProvider';
import { LanguageToggle } from './LanguageToggle';

/** Review #24 - NL | EN switch bound to the customer-side language provider. */
export function CustomerLanguageToggle({ className }) {
  const { locale, setLocale, isSwitching } = useLocalization();
  return <LanguageToggle locale={locale} setLocale={setLocale} isSwitching={isSwitching} className={className} />;
}
