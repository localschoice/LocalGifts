import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import * as rules from '@/lib/give3Rules';
import { toggleStep2, clearStep2, effectiveStep2, sanitizeStep2 } from '@/lib/give3Step2';

/**
 * Give 2.0 / GMC R2 - the NEW journey's own answers store. Deliberately separate from `giveStore.js` (the old flow keeps
 * working untouched); location (referencePoint etc.) is NOT duplicated here - the journey reads `giveStore`'s location
 * fields. Persisted in sessionStorage (same reasoning as giveStore: survive reload/Back within the session, not forever).
 *
 * Every action delegates to the pure functions in lib/give3Rules.js (unit tested); this file only merges their patches.
 * State holds stable keys/codes only, never display labels.
 */
export const useGive3Store = create(
  persist(
    (set, get) => ({
      ...rules.INITIAL_GIVE3_STATE,

      selectMoment: (momentKey) => set(rules.selectMoment(get(), momentKey)),
      togglePreference: (key) => {
        const patch = rules.togglePreference(get(), key);
        if (patch) set(patch);
      },
      selectGoal: (goalKey) => set(rules.selectGoal(get(), goalKey)),
      selectSubgoal: (subgoalKey, parentGoalKey) => set(rules.selectSubgoal(get(), subgoalKey, parentGoalKey)),
      /** Returns true when applied, or the refusal reason ('max' | 'invalid') so the UI can explain it. */
      toggleWish: (code) => {
        const res = rules.toggleWish(get(), code);
        if (res.refused) return res.refused;
        set(res.patch);
        return true;
      },
      setRelationship: (key) => set(rules.setRelationship(get(), key)),
      setOccasion: (key) => set(rules.setOccasion(get(), key)),
      setOccasionPage: (key) => { if (get().occasionPage !== (key ?? null)) set({ occasionPage: key ?? null }); },
      setParticipantCount: (key) => set(rules.setParticipantCount(get(), key)),
      setBuyerJoining: (checked) => set(rules.setBuyerJoining(checked)),
      toggleRefinement: (groupKey, valueKey) => {
        const patch = rules.toggleRefinement(get(), groupKey, valueKey);
        if (patch) set(patch);
      },
      toggleCuisine: (key) => {
        const patch = rules.toggleCuisine(get(), key);
        if (patch) set(patch);
      },
      clearGroup: (groupKey) => {
        const patch = rules.clearRefinementGroup(get(), groupKey);
        if (patch) set(patch);
      },
      setBudgetBand: (bandKey) => {
        const patch = rules.setBudgetBand(get(), bandKey);
        if (patch) set(patch);
      },
      /** Stale-session safety: drop stored keys that no longer exist in the loaded taxonomy; stamps taxonomyVersion. */
      pruneToTaxonomy: (tax) => {
        const patch = rules.pruneToTaxonomy(get(), tax);
        set(patch);
      },
      /** Direct entry (?goal/?subgoal/?wish/?occasion). Returns true if anything valid was applied. */
      applyEntryParams: (params, tax) => {
        const patch = rules.applyEntryParams(get(), params, tax);
        if (!patch) return false;
        set(patch);
        return true;
      },
      /** Remember which Gift was opened from the results and which category tab was showing; nothing else changes. */
      // #67: the match result shown on the card travels with the click, so the Gift detail page shows exactly the same explanation.
      setSelectedGift: (selectedGiftId, selectedMatch = null) => set({ selectedGiftId, selectedMatch }),
      setResultsCategory: (resultsCategoryId) => set({ resultsCategoryId }),
      /** Entry H: restrict results to one Business (null clears it; the search location is never touched). */
      setSelectedBusiness: (selectedBusinessId) => set({ selectedBusinessId }),
      // Give 1.0 Step 2
      toggleStep2: (dim, key) => set({ step2: toggleStep2(get().step2, dim, key) }),
      clearStep2: (dim) => set({ step2: clearStep2(get().step2, dim) }),
      // ONE MASTER 13 Nov §05 zero state: direct "change filters" actions.
      clearAllStep2: () => set({ step2: { ...rules.INITIAL_GIVE3_STATE.step2 }, giftType: null }),
      clearPreferences: () => set({ preferenceKeys: [] }),
      // Step 1: an optional refinement (one canonical occasion, deselectable) and a skip that leaves the occasion null.
      setRefinement: (occasionKey) => set({ occasionKey: occasionKey && get().occasionKey !== occasionKey ? occasionKey : null }),
      skipMoment: () => set({ momentKey: null, momentNeutral: false, occasionKey: null }),
      /** Voor jou shortcut: apply the resolved answers in one step (lib/voorJou/giveShortcut.js builds the patch). */
      applyShortcut: (patch) => set(patch),
      /** Gift Type is single-select: tapping the chosen one clears it (both types may then qualify). */
      setGiftType: (giftType) => set({ giftType: get().giftType === giftType ? null : giftType }),
      /** Drop choices that are no longer visible (interests changed), so no hidden filter stays active. */
      pruneStep2: (step2Tax) => {
        const s = get();
        const { selection, giftType } = effectiveStep2(s.step2, s.giftType, step2Tax, s.preferenceKeys);
        const same = JSON.stringify(selection) === JSON.stringify(sanitizeStep2(s.step2)) && giftType === s.giftType;
        if (!same) set({ step2: selection, giftType });
      },
      reset: () => set({ ...rules.INITIAL_GIVE3_STATE }),
    }),
    {
      name: 'lg-give3-answers',
      storage: createJSONStorage(() => sessionStorage),
      // actions are functions and are never serialised; only the data fields persist
      partialize: (s) => Object.fromEntries(Object.keys(rules.INITIAL_GIVE3_STATE).map((k) => [k, s[k]])),
      // A session saved before "Met wie?" was removed (26 Nov 2026) may still hold step2.who: dropped on load, so it never filters.
      merge: (persisted, current) => ({ ...current, ...(persisted ?? {}), step2: sanitizeStep2(persisted?.step2) }),
    }
  )
);

/** True once the sessionStorage state has been applied (see giveStore.js's useGiveStoreHydrated for why this exists). */
export function useGive3StoreHydrated() {
  const [hydrated, setHydrated] = useState(() => typeof window === 'undefined');
  useEffect(() => {
    if (hydrated) return undefined;
    let cancelled = false;
    const unsub = useGive3Store.persist?.onFinishHydration?.(() => {
      if (!cancelled) setHydrated(true);
    });
    Promise.resolve().then(() => {
      if (!cancelled && useGive3Store.persist?.hasHydrated?.()) setHydrated(true);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [hydrated]);
  return hydrated;
}
