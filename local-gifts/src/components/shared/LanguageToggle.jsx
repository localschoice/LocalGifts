'use client';

/**
 * Review #24 - the visible NL | EN switch. One look everywhere; the caller supplies the active locale, the setter and
 * whether a switch is still being saved (shows a small spinner and blocks double taps meanwhile).
 */
import { Loader2 } from 'lucide-react';

export function LanguageToggle({ locale, setLocale, isSwitching = false, className = '' }) {
  const pick = (next) => {
    if (next === locale || isSwitching) return;
    setLocale(next);
  };
  const btn = (code, label) => (
    <button
      type="button"
      onClick={() => pick(code)}
      aria-pressed={locale === code}
      disabled={isSwitching}
      data-testid={`lang-toggle-${code}`}
      className={`rounded-full px-2.5 py-1 transition-colors disabled:cursor-wait ${locale === code ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
    >
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="Language / Taal"
      aria-busy={isSwitching}
      className={`inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5 text-xs font-semibold ${className}`}
    >
      {isSwitching && <Loader2 className="ml-1.5 size-3 animate-spin text-muted-foreground" aria-hidden="true" />}
      {btn('nl', 'NL')}
      {btn('en', 'EN')}
    </div>
  );
}
