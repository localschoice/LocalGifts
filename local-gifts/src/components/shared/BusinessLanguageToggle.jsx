'use client';

import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LanguageToggle } from './LanguageToggle';

/** Review #24 - NL | EN switch bound to the business-side language provider. */
export function BusinessLanguageToggle({ className }) {
  const { locale, setLocale, isSwitching } = useBusinessLocalization();
  return <LanguageToggle locale={locale} setLocale={setLocale} isSwitching={isSwitching} className={className} />;
}
