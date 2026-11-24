'use client';

/**
 * Client doc "LG - Review" point 4 ("Main language must control the
 * complete account experience") — the business dashboard's real i18n
 * provider. Mirrors `LocalizationProvider.jsx` (the customer app's own,
 * proven design) closely, with two deliberate differences:
 *
 *   1. No CMS overlay — there is no `lg_cms_content`-equivalent editable
 *      content source for the business dashboard's own UI chrome (that
 *      table is customer-facing marketing/help copy). Every string here
 *      comes straight from the static dictionary (`src/lib/i18n/business`).
 *   2. The account-level source of truth is `partners.locale` (migration
 *      160), read via `useBusinessSession()` (`GET /api/business/me`'s own
 *      `locale` field) — NOT `profiles.locale` (that's the CUSTOMER
 *      account concept; a business owner's own `profiles.locale` is a
 *      separate, unrelated value used only for account-email templates
 *      that don't know about "business" at all).
 *
 * Initial render is always `DEFAULT_LOCALE` ('en'), identical server/client
 * — no hydration mismatch. A guest (the sign-in page, before any session
 * exists) falls back to a `localStorage` choice, same one-time deferred
 * read pattern `LocalizationProvider.jsx` already established (satisfies
 * `react-hooks/set-state-in-effect` without a spinner gate). Once
 * `useBusinessSession()` resolves for a signed-in business, its real
 * `locale` wins over the local/guest fallback.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useBusinessSession, BUSINESS_SESSION_QUERY_KEY } from '@/hooks/useBusinessSession';
import { useUpdateNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { readSavedLocale, saveLocale } from '@/lib/i18n/locale';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, dictionaries } from '@/lib/i18n/business';

const BusinessLocalizationContext = createContext({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, fallback) => fallback,
  isSwitching: false,
});

export const useBusinessLocalization = () => useContext(BusinessLocalizationContext);

function readStoredLocale() {
  try {
    return readSavedLocale(); // Review #24 - the one shared choice (customer + business)
  } catch {
    return null; // localStorage unavailable (private mode, etc.) — stay on default
  }
}

export function BusinessLocalizationProvider({ children }) {
  const [localLocale, setLocalLocale] = useState(DEFAULT_LOCALE);
  const hasReadStorage = useRef(false);

  useEffect(() => {
    queueMicrotask(() => {
      const stored = readStoredLocale();
      if (stored) setLocalLocale(stored);
      hasReadStorage.current = true;
    });
  }, []);

  // `useBusinessSession()` is the SAME cached `['business-session']` query
  // every other business-dashboard screen already reads (AuthGuard.jsx,
  // the shell layout, etc.) — this adds no new network call. It naturally
  // resolves to `undefined` while signed out (the sign-in page, a session
  // check still in flight), which is exactly when the local/guest fallback
  // below should apply instead.
  const { data: session } = useBusinessSession();
  const sessionLocale = session?.locale && SUPPORTED_LOCALES.includes(session.locale) ? session.locale : null;

  const locale = sessionLocale ?? localLocale;

  // Review #24 - a signed-in business saves the choice on the account (partners.locale) too; the cached session is
  // updated at once because the account's language wins over the local one.
  const queryClient = useQueryClient();
  const updatePrefs = useUpdateNotificationPreferences();

  function setLocale(nextLocale) {
    if (!SUPPORTED_LOCALES.includes(nextLocale)) return;
    setLocalLocale(nextLocale);
    saveLocale(nextLocale);
    if (session) {
      queryClient.setQueryData(BUSINESS_SESSION_QUERY_KEY, (old) => (old ? { ...old, locale: nextLocale } : old));
      updatePrefs.mutate({ locale: nextLocale });
    }
  }

  const dict = dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
  function t(key, fallback) {
    const value = dict[key];
    return value !== undefined ? value : fallback;
  }

  return (
    <BusinessLocalizationContext.Provider value={{ locale, setLocale, t, isSwitching: updatePrefs.isPending }}>
      {children}
    </BusinessLocalizationContext.Provider>
  );
}
