"use client";

/**
 * Review #24 - NL | EN for the LocalGifts admin portal (/lg-admin) only. The classic Locals Choice /admin never
 * mounts this provider, so it stays exactly as it was.
 *
 * Why a translation layer instead of t() calls: the portal reuses ~145 shared page/component files that the classic
 * admin also renders. Rewriting every string in them would fork them; instead this provider translates what is on
 * screen from one Dutch dictionary (dictionary.nl.js) and switches back to the original English on demand.
 * Dutch is the default for a first visit; the choice is remembered in the browser.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { startTranslating } from "./translator";

const STORAGE_KEY = "lg_admin_locale";
const AdminLocaleContext = createContext(null);

export function useAdminLocale() {
  return useContext(AdminLocaleContext); // null outside the LG portal
}

export function AdminLocaleProvider({ children }) {
  const [locale, setLocaleState] = useState("nl");
  const [isSwitching, setIsSwitching] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === "en" || stored === "nl") setLocaleState(stored);
      } catch { /* default stays */ }
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    return startTranslating(locale);
  }, [locale]);

  const setLocale = useCallback((next) => {
    if (next !== "en" && next !== "nl") return;
    setIsSwitching(true);
    setLocaleState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* best-effort */ }
    setTimeout(() => setIsSwitching(false), 450);
  }, []);

  const value = useMemo(() => ({ locale, setLocale, isSwitching }), [locale, setLocale, isSwitching]);
  return <AdminLocaleContext.Provider value={value}>{children}</AdminLocaleContext.Provider>;
}
