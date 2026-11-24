import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * LocalGifts 1.0 section 9: which Gift Calendar entry the gift being chosen is for. Set when Give is opened from a calendar occasion (or a reminder),
 * read by checkout so the purchase is tagged to that occasion (its status then moves Gift needed -> arranged -> ... on the calendar), cleared when the
 * purchase is completed. Kept in sessionStorage so it survives Give -> Gift page -> checkout, never longer.
 */
export const useCalendarContextStore = create(
  persist(
    (set) => ({
      calType: null, // 'holiday' | 'personal_date'
      calId: null,
      calYear: null,
      calDate: null, // the occasion's day (YYYY-MM-DD): checkout pre-fills "send later" for it
      calAt: null, // when it was set (ms): an old context is ignored, so it can never tag an unrelated purchase
      set: (calType, calId, calYear, calDate = null) => set({ calType, calId, calYear, calDate, calAt: Date.now() }),
      clear: () => set({ calType: null, calId: null, calYear: null, calDate: null, calAt: null }),
    }),
    {
      name: 'lg-calendar-context',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ calType: s.calType, calId: s.calId, calYear: s.calYear, calDate: s.calDate, calAt: s.calAt }),
    }
  )
);

/** The `calendar_moment_*` fields checkout sends, or {} when the gift is not for a calendar entry. */
const CONTEXT_MAX_AGE_MS = 3 * 60 * 60 * 1000;
export function calendarMomentPayload(s) {
  const fresh = s.calAt && Date.now() - s.calAt < CONTEXT_MAX_AGE_MS;
  return fresh && s.calType && s.calId && s.calYear ? { calendar_moment_type: s.calType, calendar_moment_id: s.calId, calendar_moment_year: s.calYear } : {};
}
