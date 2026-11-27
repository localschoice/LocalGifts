'use client';

import { Moon, Sun } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useTheme } from './useTheme';

/** Header sun/moon switch (44 x 44 px target). Light theme shows the moon (switch to dark), dark theme shows the sun. */
export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLocalization();
  const dark = theme === 'dark';
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={dark}
      aria-label={dark ? t('hdr.theme.to_light', 'Switch to light mode') : t('hdr.theme.to_dark', 'Switch to dark mode')}
      data-testid="nav-theme-toggle"
      data-theme-state={theme}
      className={`flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-[background-color,opacity] hover:bg-muted active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    >
      <Icon className="size-[22px]" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
