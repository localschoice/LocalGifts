'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { isThemeablePath } from '@/lib/theme';
import { useTheme } from './useTheme';

/**
 * Applies the saved Light / Dark choice to <html> for consumer routes (mounted once in the (customer) layout). Routes that keep their own
 * design (business app, website pages, Gift Reveal; see lib/theme.js) are always light, and leaving the consumer app removes the class.
 * A theme switch fades colours for ~250 ms (not with reduced motion); a route change applies at once.
 */
export function ThemeSync() {
  const { theme } = useTheme();
  const pathname = usePathname();
  const prevTheme = useRef(theme);

  useEffect(() => {
    const root = document.documentElement;
    const dark = theme === 'dark' && isThemeablePath(pathname);
    const switching = prevTheme.current !== theme;
    prevTheme.current = theme;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let timer;
    if (switching && !reduce) {
      root.classList.add('theme-transition');
      timer = window.setTimeout(() => root.classList.remove('theme-transition'), 300);
    }
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : '';
    return () => window.clearTimeout(timer);
  }, [theme, pathname]);

  useEffect(() => () => {
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-transition');
    root.style.colorScheme = '';
  }, []);

  return null;
}
