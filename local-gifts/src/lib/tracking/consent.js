/**
 * The visitor's cookie choice: necessary (always on), analytics, marketing. Stored per browser in localStorage under
 * `lg_consent_v1` with the policy version and the time of the choice. Raising CONSENT_VERSION asks everyone again.
 * Storage can be missing (private mode, blocked site data): the choice then lives in memory for this page session only.
 */
import { create } from 'zustand';
import { ANALYTICS_AVAILABLE, MARKETING_AVAILABLE } from './config';

export const CONSENT_STORAGE_KEY = 'lg_consent_v1';
export const CONSENT_VERSION = 1;

function readStoredConsent() {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY) || 'null');
    if (parsed && parsed.version === CONSENT_VERSION && typeof parsed.analytics === 'boolean' && typeof parsed.marketing === 'boolean') return parsed;
  } catch { /* unreadable: ask again */ }
  return null;
}

export const useConsentStore = create((set) => ({
  // Read straight away on the client so tracking code that runs before the first effect already knows the choice. UI must wait for
  // `loaded` (set in an effect) so the server render and the first client render match.
  consent: readStoredConsent(),
  loaded: false,
  settingsOpen: false,
  markLoaded: () => set({ loaded: true, consent: readStoredConsent() }),
  save: ({ analytics, marketing }) => {
    const consent = {
      version: CONSENT_VERSION,
      necessary: true,
      analytics: !!analytics && ANALYTICS_AVAILABLE,
      marketing: !!marketing && MARKETING_AVAILABLE,
      updated_at: new Date().toISOString(),
    };
    try { window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consent)); } catch { /* memory only */ }
    set({ consent, settingsOpen: false });
  },
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
}));

export const getConsent = () => useConsentStore.getState().consent;
export const hasAnalyticsConsent = () => ANALYTICS_AVAILABLE && getConsent()?.analytics === true;
export const hasMarketingConsent = () => MARKETING_AVAILABLE && getConsent()?.marketing === true;
export const openCookieSettings = () => useConsentStore.getState().openSettings();
