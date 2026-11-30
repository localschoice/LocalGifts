'use client';

import { useId } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useTheme } from './useTheme';

/**
 * Light / Dark switch, a row in the consumer menu panel (client brief "Header refinement", 30 Nov 2026: the toggle moved from the header
 * into the hamburger menu). The whole row is the 44 px tap target; a switch shows the state. Applies at once, the panel stays open.
 */
export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLocalization();
  const labelId = useId();
  const dark = theme === 'dark';
  const Icon = dark ? Moon : Sun;
  return (
    <button
      type="button"
      role="switch"
      onClick={toggleTheme}
      aria-checked={dark}
      aria-labelledby={labelId}
      title={dark ? t('hdr.theme.to_light', 'Switch to light mode') : t('hdr.theme.to_dark', 'Switch to dark mode')}
      data-testid="menu-theme-toggle"
      data-theme-state={theme}
      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 text-left text-[15px] font-semibold text-foreground transition-[background-color,opacity] hover:bg-muted active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden="true" />
        <span id={labelId}>{t('hdr.menu.dark_mode', 'Dark mode')}</span>
      </span>
      <span
        aria-hidden="true"
        data-testid="menu-theme-switch"
        className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors ${dark ? 'border-primary bg-primary' : 'border-border bg-input'}`}
      >
        <span className={`absolute left-0.5 size-[18px] rounded-full bg-white shadow-sm transition-transform ${dark ? 'translate-x-4' : 'translate-x-0'}`} />
      </span>
    </button>
  );
}
