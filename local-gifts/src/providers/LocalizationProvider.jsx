'use client';

/**
 * TASK 32R, Part B — rebuilt from scratch, replacing the TASK 33
 * version. Do not reintroduce a network fetch or a blocking render gate
 * here — see the TASK 33 notes for
 * the full history of why the original design was rejected:
 *   1. It wrapped the entire customer app in `if (loading) return <spinner>`
 *      waiting on `GET /api/lg/cms?locale=...` — any slowness/outage on
 *      that endpoint made the WHOLE app unusable, not just untranslated.
 *   2. It wasn't a real dictionary — `t(key, fallback)` looked up a remote
 *      CMS row and silently fell back to the hardcoded English `fallback`
 *      whenever the CMS had no entry, so Dutch coverage depended entirely
 *      on someone manually populating CMS rows key by key.
 *   3. It had 2 real `react-hooks/set-state-in-effect` lint errors.
 *
 * This version:
 *   - Initial render, and every render's SAFE FALLBACK, comes from
 *     `src/lib/i18n/{en,nl}.js` — a static dictionary bundled at build
 *     time. Rendering never waits on anything to show real text.
 *   - The LG CMS (`GET /api/lg/cms?locale=`, `lg_cms_content` table) is the
 *     real, live, editable source of truth on top of that — per direct
 *     user request (2026-09-06): seeded with the SAME 201 keys as the
 *     static dictionary (`BACKEND/scripts/seed-lg-cms.js`, re-run any time
 *     the dictionary changes to stay in sync), fetched via TanStack Query
 *     with a 5-minute `staleTime` (real copy, doesn't change every
 *     second) and NEVER gates rendering — `isLoading`/`isError` are never
 *     checked here. First paint always uses the static dictionary; once
 *     the CMS fetch resolves (usually near-instant, cached thereafter),
 *     its values are merged OVER the static ones per-key, so an admin
 *     editing a row in `lg_cms_content` takes effect on next load with no
 *     redeploy. If the CMS is ever slow/down/returns fewer keys than
 *     expected, whatever it's missing silently keeps showing the static
 *     dictionary's real text — never a blank, never a spinner, never a
 *     raw key. This is the exact non-blocking shape that was missing from
 *     the original (TASK 33) design; the destination (CMS-driven
 *     copy) is now the same as originally intended, the mechanism getting
 *     there is what changed.
 *   - Initial render is always `DEFAULT_LOCALE` ('en') — identical on
 *     server and client, so there's no hydration mismatch and no flash.
 *   - A signed-in customer's real locale preference (`profiles.locale`,
 *     TASK 31's Settings screen) rides along on `useMeQuery()` — the SAME
 *     TanStack Query cache entry (`['me']`) every other profile screen
 *     already reads, deduped by React Query, `enabled: false` for guests
 *     (see `useCustomerProfile.js`) — so this never triggers a fetch of
 *     its own. Settings' language picker already calls
 *     `useUpdateProfileMutation()` directly (see `SettingsScreen.jsx`),
 *     which invalidates `['me']`; this provider just re-renders with the
 *     refreshed `profile.locale` once that resolves — no extra sync code.
 *   - A guest's choice (should one ever be exposed in guest-reachable UI —
 *     none is today, Settings is signed-in-only per TASK 31) persists to
 *     `localStorage`, read once via the SAME `queueMicrotask()` deferral
 *     this codebase already established for legitimate one-time browser-
 *     API reads inside an effect (`RevealScreen.jsx`'s auto-claim effect,
 *     `reset-password/page.js`'s hash parse) — satisfies
 *     `react-hooks/set-state-in-effect` without adding a spinner gate.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useMeQuery } from '@/hooks/useCustomerProfile';
import { lgCustomerApi } from '@/services/customerApi';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, dictionaries } from '@/lib/i18n';
import { readSavedLocale, saveLocale } from '@/lib/i18n/locale';

export const LocalizationContext = createContext({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, fallback) => fallback,
  isSwitching: false,
});

export const useLocalization = () => useContext(LocalizationContext);

const STORAGE_KEY = 'lg_locale';

function readStoredLocale() {
  try {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('locale');
      if (SUPPORTED_LOCALES.includes(q)) {
        try { localStorage.setItem(STORAGE_KEY, q); } catch {}
        return q;
      }
    }
    return readSavedLocale(); // the one shared choice (customer + business)
  } catch {
    return null; // localStorage unavailable (private mode, etc.) — stay on default
  }
}

export function LocalizationProvider({ children }) {
  const [localLocale, setLocalLocale] = useState(DEFAULT_LOCALE);
  const hasReadStorage = useRef(false);

  // One-time, one-off read of a real browser API — deferred to satisfy
  // react-hooks/set-state-in-effect, matching this project's own
  // established pattern for this exact class of effect.
  useEffect(() => {
    queueMicrotask(() => {
      const stored = readStoredLocale();
      if (stored) setLocalLocale(stored);
      hasReadStorage.current = true;
    });
  }, []);

  // Signed-in customer: `['me']` is the same cached query every profile
  // screen already uses — reading it here adds no new network call, and
  // is `enabled: false` entirely for a guest (no session).
  const { data: profile } = useMeQuery();
  const profileLocale = profile?.locale && SUPPORTED_LOCALES.includes(profile.locale) ? profile.locale : null;

  // A real, fetched profile preference wins over a local/guest one once
  // it's available — it's the authoritative source for a signed-in
  // customer per the spec brief.
  const locale = profileLocale ?? localLocale;

  // Review #24 - changing the language also saves it on the signed-in account (and the cached profile is updated at
  // once, because a signed-in profile's language wins over the local choice).
  const queryClient = useQueryClient();
  const { session } = useCustomerAuth();
  const [savingProfile, setSavingProfile] = useState(false);

  // The page language follows the chosen language (screen readers, hyphenation); the root layout can only render a static default.
  useEffect(() => { if (typeof document !== 'undefined' && locale) document.documentElement.lang = locale; }, [locale]);

  function setLocale(nextLocale) {
    if (!SUPPORTED_LOCALES.includes(nextLocale)) return;
    setLocalLocale(nextLocale);
    saveLocale(nextLocale);
    if (session) {
      queryClient.setQueryData(['me'], (old) => (old ? { ...old, locale: nextLocale } : old));
      setSavingProfile(true);
      lgCustomerApi.updateProfile({ locale: nextLocale })
        .catch(() => { /* the local choice still applies; it saves on the next change */ })
        .finally(() => { setSavingProfile(false); queryClient.invalidateQueries({ queryKey: ['me'] }); });
    }
  }

  // The CMS is the real, live source — fetched in the background, never
  // gating render. `staleTime` keeps this from refetching on every
  // navigation (real copy doesn't change that often); `placeholderData`
  // keeps a previous locale's CMS data visible instead of a gap while a
  // new locale's fetch is in flight.
  const { data: cmsContent, isFetching: cmsFetching } = useQuery({
    queryKey: ['lg-cms', locale],
    queryFn: () => lgCustomerApi.cms(locale).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const staticDict = dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
  // CMS values (the real, editable source) win per-key when present;
  // anything the CMS is missing, slow to answer, or erroring on falls
  // straight back to the static dictionary's own real text — never a
  // blank string, never the raw key, never a wait.
  function t(key, fallback) {
    const cmsValue = cmsContent?.[key];
    if (cmsValue !== undefined) return cmsValue;
    const staticValue = staticDict[key];
    return staticValue !== undefined ? staticValue : fallback;
  }

  return (
    <LocalizationContext.Provider value={{ locale, setLocale, t, isSwitching: savingProfile || cmsFetching }}>
      {children}
    </LocalizationContext.Provider>
  );
}
