'use client';

import { useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY, readStoredTheme } from '@/lib/theme';

// One browser-wide theme value: localStorage is the store, a window event tells every subscriber (this tab) and `storage` (other tabs).
const EVENT = 'lg-theme-change';

function subscribe(cb) {
  const onStorage = (e) => { if (e.key === THEME_STORAGE_KEY) cb(); };
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', onStorage); };
}

export function setTheme(next) {
  try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* private mode: the choice still applies to this page */ }
  window.__lgTheme = next;
  window.dispatchEvent(new Event(EVENT));
}

function snapshot() {
  return window.__lgTheme ?? readStoredTheme();
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light');
  return { theme, setTheme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
