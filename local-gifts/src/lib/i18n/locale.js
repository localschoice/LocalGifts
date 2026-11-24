/**
 * Review #24 - ONE shared language choice for the whole LocalGifts app (customer, business, onboarding, checkout).
 * The customer and business providers used to keep separate choices under different storage keys; they now read
 * and write the same one, so switching language on any screen carries over to every other screen and to the next
 * visit. Dutch is the default for a first visit.
 */
export const SUPPORTED_LOCALES = ['en', 'nl'];
export const FIRST_VISIT_LOCALE = 'nl';
export const LOCALE_STORAGE_KEY = 'lg_locale';
const LEGACY_BUSINESS_KEY = 'lg_business_locale';

export function readSavedLocale() {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_BUSINESS_KEY);
    return SUPPORTED_LOCALES.includes(stored) ? stored : null;
  } catch {
    return null; // private mode etc. - stay on the default
  }
}

export function saveLocale(locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    localStorage.setItem(LEGACY_BUSINESS_KEY, locale); // keeps any older code reading the business key in step
  } catch {
    /* best-effort persistence only */
  }
}
