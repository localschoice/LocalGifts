import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { safeGet, safeSet } from '../lib/safeStorage';

const ThemeContext = createContext(null);
const THEME_KEY = 'lc_theme';

function getInitialTheme() {
  const stored = safeGet(THEME_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  if (window.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light';
  return 'dark';
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getInitialTheme);
  // Tracks whether the user has ever picked a theme themselves, so a later OS-level
  // scheme change doesn't silently override their explicit choice.
  const userSetRef = useRef(!!safeGet(THEME_KEY));

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    safeSet(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const mql = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mql) return;
    const handler = (e) => {
      if (userSetRef.current) return;
      setThemeState(e.matches ? 'light' : 'dark');
    };
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  const setTheme = (next) => {
    userSetRef.current = true;
    setThemeState(next);
  };
  const toggleTheme = () => {
    userSetRef.current = true;
    setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
