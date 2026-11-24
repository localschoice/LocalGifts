import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * TASK 4 — the Give flow's own answers/session store.
 *
 * A dedicated store, NOT a share of `discoverStore.js` — same reasoning
 * this codebase already established for keeping `discoverStore`/
 * `giftWizardStore`/`locationStore` as three separate feature-scoped
 * stores rather than one shared one (see `discoverStore.js`'s own header
 * comment): each feature's reset/persistence semantics are its own,
 * mixing them would make one feature's `reset()` liable to clobber
 * another's unrelated state.
 *
 * Persistence: `sessionStorage`, deliberately, not `localStorage` — same
 * investigated choice `discoverStore.js` made and documented, applied here
 * for the same underlying reason. Spec §9 ("State persistence and
 * refresh") only ever asks for Back to restore answers/search/selected
 * place/location/scroll/result-ids WITHIN the current session — it never
 * asks for a resurrected stale draft on a brand-new future visit (that
 * would be actively wrong: showing "Up to €25 · Birthday" from three days
 * ago when the customer opens Give fresh next week is not what "Back
 * restores state" means). `sessionStorage`'s exact semantics — persists
 * across reloads/navigation within one tab/session, gone once that
 * session ends — match this literally; `localStorage` would not.
 *
 * `reset()` is ONE action, not scattered per-field resets — same pattern
 * `discoverStore.reset()` established, for the same reason (a single,
 * auditable "what does starting over actually mean" definition).
 */
export const useGiveStore = create(
  persist(
    (set, get) => ({
      budget: null, // one of constants/give's GIVE_BUDGET values — required, Step 1
      // #52 Give 2.0 - the new wizard's own answers (the old fields above/below stay for code paths that still read them).
      goal: null, // goal system_key, optional
      goalWish: null, // wish system_key (belongs to `goal`), optional
      surpriseMe: false, // exclusive with `wishes` (the outcomes)
      giftType: [], // 'value' | 'offer' (hard filter); empty = both
      budgetBand: null, // GIVE2_BUDGET_BAND key - mutually exclusive with the two fields below
      budgetMaxCents: null, // custom maximum in integer cents (> 0)
      budgetUnlimited: false, // "No preference"
      occasion: null, // taxonomy item id — optional, clearable, Step 1
      route: null, // 'place' | 'category' | 'unsure' — set in Step 2 (later task)
      category: null, // taxonomy item id — Step 2B (later task)
      preferences: [], // up to 3 taxonomy item ids — Step 2B (later task)
      // Review-doc item 15 ("Give Flow — Reason, Gift Wishes & Admin
      // Selection") — "What would make them happy?", the fixed 10-option
      // wish question that now replaces Step 2B's category+preferences
      // picker in the customer flow (admin Taxonomy Settings/category
      // assignment stays untouched on the backend — see
      // constants/give.js:GIVE_WISHES's own comment). No cap on the
      // customer side (unlike admin's own 3-per-Gift tagging cap).
      wishes: [], // array of GIVE_WISH_KEY strings — capped at 3, enforced by toggleWish() below
      // Review #20 — optional attribute ids from Give's compact group controls
      // ("Handig om te weten"). No cap; compared by id against Gifts' attributes.
      attributes: [],
      // UXUI pack §3 rebuild — the new 5-step wizard's own Step 1 ("For
      // who?") and part of Step 2 ("Occasion & date/time"). Free-text, same
      // shape `PersonaliseScreen.jsx` already collects post-purchase (no
      // saved-recipients backend exists — see `lib/recentGiveRecipients.js`
      // for the lightweight client-side "recent recipients" convenience
      // list this flow uses instead of a real directory).
      recipientName: '',
      recipientEmail: '',
      // Gift Matching Center: optional "How do you know the recipient?" (partner|friend|family|colleague|other). null = skipped (neutral).
      recipientRelationship: null,
      scheduledDate: '', // 'YYYY-MM-DD', optional
      scheduledTime: '', // 'HH:mm', optional
      searchText: '', // Step 2A place search (later task)
      selectedPlaceId: null, // Step 2A (later task)
      referencePoint: null, // { label, lat, lng } — same shape as discoverStore's
      defaultReferencePoint: null, // Haarlem — fetched once, reused without a repeat API call
      nearMeActive: false, // spec §2: "Near me persists for the session until manual location change or session end"
      scrollPosition: 0, // spec §9 "Back restores... scroll position" — one value to start; revisit per-screen only if a later task finds it's actually needed
      orderedResultIds: [], // spec §9 "existing ordered result IDs" — populated by the results task (TASK 5+), not this one
      // TASK 6 — new field, added for a real reason (per TASK 5's own
      // "don't add fields silently" instruction): `null` = no cap, matching
      // `GET /api/lg/give/results`'s own "omitted radius_km = no cap"
      // convention (already the real, tested default behavior for
      // category/unsure routes — TASK 2/3's own fixtures never passed
      // radius_km). Nothing in this task's own source docs specifies a
      // default Give radius distinct from that, so this does NOT introduce
      // a new default cap — it exists purely so 3E's "Expand search area"
      // recovery action has a real field to mutate once TASK 7's location/
      // radius picker gives it a non-null value to expand FROM. Documented
      // honestly in this task's own report: with no cap set today, this
      // action is real but currently a no-op most of the time.
      // TASK 7 investigation/decision (per its own brief's explicit ask):
      // kept at `null` (no cap) — no supplied Give spec/contract/mock
      // anywhere specifies a numeric default radius for Give, and
      // `GET /api/lg/give/results`/`places` already treat an omitted
      // `radius_km` as the real, documented "no cap" state (TASK 3). Every
      // prior Give task's own test fixtures (TASK 2/3/5/6) were built and
      // verified against this exact no-cap default. No customer-facing
      // radius control exists in Give (confirmed: no supplied mock shows
      // one) — this task deliberately does not add one. (Discover's own
      // default was originally 10km but was changed to match this same
      // no-cap default per a later direct user bug fix — see
      // discoverStore.js.)
      radiusKm: null,
      // TASK 7 — real reason for this field: L2's inline banner (spec §2's
      // "Denied, unavailable, timeout or invalid coordinates keep the
      // previous location active") needs to survive the location-picker
      // SHEET closing and render on whichever page the customer was
      // already on — a value that must outlive the sheet's own component
      // lifetime, hence store state, not local state. Cleared on dismiss
      // ("Continue with Haarlem") or a subsequent successful location change.
      locationError: null,

      setBudget: (budget) => set({ budget }),

      // #52 Give 2.0
      /** Choosing a goal clears a wish that belongs to another goal (callers pass `keepWish` when the wish is under the new goal). */
      setGoal: (goal, keepWish = false) => set((s) => ({ goal, goalWish: keepWish ? s.goalWish : null })),
      setGoalWish: (goal, goalWish) => set({ goal, goalWish }),
      clearGoal: () => set({ goal: null, goalWish: null }),
      /** "Laat me verrassen" is exclusive: turning it on clears the outcomes. */
      setSurpriseMe: (on) => set((s) => ({ surpriseMe: on, wishes: on ? [] : s.wishes })),
      toggleGiftType: (type) => set((s) => ({ giftType: s.giftType.includes(type) ? s.giftType.filter((x) => x !== type) : [...s.giftType, type] })),
      clearGiftType: () => set({ giftType: [] }),
      /** Band, custom maximum and "no preference" are mutually exclusive - setting one clears the others. */
      setBudgetBand: (budgetBand) => set({ budgetBand, budgetMaxCents: null, budgetUnlimited: false }),
      setBudgetMaxCents: (budgetMaxCents) => set({ budgetMaxCents, budgetBand: null, budgetUnlimited: false }),
      setBudgetUnlimited: () => set({ budgetUnlimited: true, budgetBand: null, budgetMaxCents: null }),
      clearBudget: () => set({ budgetBand: null, budgetMaxCents: null, budgetUnlimited: false }),
      /** Clear the selected attributes of ONE group (by id list). */
      clearAttributeIds: (ids) => set((s) => ({ attributes: (s.attributes ?? []).filter((x) => !ids.includes(x)) })),

      /** Clearable — calling with `null` clears it (spec §1: "A selected occasion can be cleared"). */
      setOccasion: (occasion) => set({ occasion }),

      setRoute: (route) => set({ route }),
      setCategory: (category) => set({ category }),
      setPreferences: (preferences) => set({ preferences }),
      setWishes: (wishes) => set({ wishes }),
      toggleAttribute: (id) =>
        set((s) => ({ attributes: (s.attributes ?? []).includes(id) ? s.attributes.filter((x) => x !== id) : [...(s.attributes ?? []), id] })),
      clearAttributes: () => set({ attributes: [] }),
      // UXUI pack §3 mock, screen 4: "Kies maximaal 3 wensen" (max 3) — a
      // real, unambiguous cap the old flow's `wishes` field deliberately
      // did NOT have (see that field's own original comment). Enforced
      // here, in the store, not just in one screen's UI, so no future
      // caller can silently bypass it.
      toggleWish: (key) =>
        set((s) => {
          if (s.wishes.includes(key)) return { wishes: s.wishes.filter((k) => k !== key) };
          if (s.wishes.length >= 3) return {};
          return { wishes: [...s.wishes, key], surpriseMe: false };
        }),
      setRecipientName: (recipientName) => set({ recipientName }),
      setRecipientEmail: (recipientEmail) => set({ recipientEmail }),
      setRecipientRelationship: (recipientRelationship) => set({ recipientRelationship }),
      setScheduledDate: (scheduledDate) => set({ scheduledDate }),
      setScheduledTime: (scheduledTime) => set({ scheduledTime }),
      setSearchText: (searchText) => set({ searchText }),
      setSelectedPlaceId: (selectedPlaceId) => set({ selectedPlaceId }),
      setReferencePoint: (referencePoint) => set({ referencePoint }),
      setNearMeActive: (nearMeActive) => set({ nearMeActive }),
      setScrollPosition: (scrollPosition) => set({ scrollPosition }),
      setOrderedResultIds: (orderedResultIds) => set({ orderedResultIds }),
      setRadiusKm: (radiusKm) => set({ radiusKm }),
      setLocationError: (locationError) => set({ locationError }),

      /**
       * A successful location change — sets referencePoint + nearMeActive
       * together and clears any stale L2 banner (spec: a later success
       * naturally supersedes an earlier failure's message).
       */
      applyReferencePoint: (referencePoint, { nearMe = false } = {}) =>
        set({ referencePoint, nearMeActive: nearMe, locationError: null }),

      /** Called once, on first load — never overwrites an already-set referencePoint (mirrors discoverStore's setDefaultReferencePoint exactly). */
      setDefaultReferencePoint: (point) =>
        set((s) => ({
          defaultReferencePoint: point,
          referencePoint: s.referencePoint ?? point,
        })),

      reset: () => {
        const { defaultReferencePoint } = get();
        set({
          budget: null,
          goal: null,
          goalWish: null,
          surpriseMe: false,
          giftType: [],
          budgetBand: null,
          budgetMaxCents: null,
          budgetUnlimited: false,
          occasion: null,
          route: null,
          category: null,
          preferences: [],
          wishes: [],
          attributes: [],
          recipientName: '',
          recipientEmail: '',
          recipientRelationship: null,
          scheduledDate: '',
          scheduledTime: '',
          searchText: '',
          selectedPlaceId: null,
          referencePoint: defaultReferencePoint,
          nearMeActive: false,
          scrollPosition: 0,
          orderedResultIds: [],
          radiusKm: null,
          locationError: null,
        });
      },
    }),
    {
      name: 'lg-give-answers', // distinct from discoverStore's 'lg-discover-filters' key
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);

/**
 * TASK 6 — extracted from a real bug TASK 5 first found and fixed inline
 * (see GiveWhatYouKnowScreen.jsx's own detailed comment on it): `giveStore`
 * is sessionStorage-persisted, and zustand's persist middleware can only
 * actually read sessionStorage CLIENT-SIDE. On a fresh full navigation
 * (Next's server-render pass, or a hard refresh), the FIRST client render
 * still sees the store's pre-hydration defaults — any code that makes a
 * one-time decision off the store's fields (a resume substate, a redirect
 * guard) on that first render will act on stale defaults and never
 * reconsider once hydration actually completes a moment later. TASK 6 hit
 * the SAME bug independently in `GiveResultsScreen.jsx`'s own "redirect to
 * Step 1 if budget/route are unset" guard — confirmed live: a real
 * `route`/`budget` genuinely existed in sessionStorage, but a fresh
 * navigation to `/give/results` still bounced straight back to `/give`
 * before hydration resolved. Pulled out here as one shared hook so a THIRD
 * screen doesn't have to rediscover this the hard way — gate any
 * store-dependent one-time effect on this before acting.
 *
 * SSR safety (a second real bug, found live via a Next dev-overlay "1 Issue"
 * badge that turned out to be a genuine server-side 500, not cosmetic —
 * `TypeError: Cannot read properties of undefined (reading 'hasHydrated')`,
 * confirmed in `.next/dev/logs/next-development.log`): `useGiveStore.persist`
 * is undefined during Next's server render pass (no `sessionStorage` exists
 * in Node, so the persist middleware never attaches its `.persist` helper
 * API there at all) — calling `.hasHydrated()` unguarded crashed the SSR
 * render every single time.
 *
 * A first fix attempt (`useGiveStore.persist?.hasHydrated?.() ?? true`)
 * stopped the crash but broke real client behavior: on a genuinely fresh
 * client navigation, that same `?? true` fallback made `hydrated` start
 * `true` too, which is exactly the original bug's condition again
 * (deciding off pre-hydration store defaults) — confirmed live, a real
 * `route: 'place'` in sessionStorage still bounced to Step 1 on a fresh
 * `/give/results` load. The correct guard distinguishes "no `window`"
 * (true SSR — no later hydration event will ever fire, so `true` is
 * actually right there) from "`window` exists but `.persist` isn't
 * attached yet" (still-loading client — must default to `false`, the
 * original, correct behavior), rather than treating both the same way.
 */
export function useGiveStoreHydrated() {
  const [hydrated, setHydrated] = useState(() => typeof window === 'undefined'); // SSR: no hydration event exists to wait for, so true there; ALWAYS false on first client render — see below for why this is never read synchronously off `hasHydrated()` on the client.
  useEffect(() => {
    if (hydrated) return undefined;
    let cancelled = false;
    const unsub = useGiveStore.persist?.onFinishHydration?.(() => {
      if (!cancelled) setHydrated(true);
    });
    // Real finding (confirmed live via console logging, not assumed):
    // `useGiveStore.persist.hasHydrated()` can report `true` on the VERY
    // FIRST client render — before `getState()` actually reflects the
    // rehydrated sessionStorage values — so checking it synchronously in
    // this hook's own `useState` initializer (an earlier version of this
    // fix did exactly that) re-introduced the original redirect-too-early
    // bug despite `hasHydrated()` technically returning `true`. Deferring
    // the hydrated-`true` decision by one microtask (after `onFinishHydration`
    // has had a chance to fire, or after any in-flight internal rehydration
    // microtask settles) is what actually lines up `hydrated` with the
    // store's real, applied state — confirmed fixed live, not theorized.
    Promise.resolve().then(() => {
      if (!cancelled && useGiveStore.persist?.hasHydrated?.()) setHydrated(true);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [hydrated]);
  return hydrated;
}
