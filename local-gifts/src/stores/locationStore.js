import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * The partner's currently-selected location. TASK 2's own finding
 * confirmed a real partner can own more than one location ("2 of 5 real
 * partners in the project each own 2") — every gift-management endpoint is
 * location-scoped (`/locations/:locationId/lg/gifts`), so this app needs
 * to know which one it's operating on.
 *
 * No location-picker screen exists in spec §3's route table — this is a
 * TASK 11 addition, the minimal version needed: `useCurrentLocation()`
 * (src/hooks/useLocations.js) auto-selects when a partner has exactly one
 * location, and only surfaces a picker (`components/shared/LocationPicker`)
 * when they have more than one. Persisted to localStorage (not
 * sessionStorage) — unlike the wizard draft, which is deliberately
 * transient, remembering "which of my venues am I managing" across
 * browser sessions is exactly what a real merchant with multiple
 * locations would want, same reasoning a real multi-store POS app uses.
 */
export const useLocationStore = create(
  persist(
    (set) => ({
      locationId: null,
      setLocationId: (locationId) => set({ locationId }),
    }),
    {
      name: 'lg-current-location',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
