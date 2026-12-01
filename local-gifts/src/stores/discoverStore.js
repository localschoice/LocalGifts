import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { selectionIds } from '@/lib/regionSelection';

/**
 * TASK 23, Part A — the shared Discover filter/sort/location/tab store.
 *
 * Persistence: `sessionStorage`, not `localStorage` — a deliberate choice,
 * investigated against this codebase's own two existing precedents rather
 * than defaulted. `src/stores/locationStore.js` (merchant app, TASK 11)
 * uses `localStorage` because "which of my venues am I managing" is a
 * durable preference a returning merchant wants remembered across separate
 * future visits. `src/stores/giftWizardStore.js` (merchant app, TASK 11)
 * uses `sessionStorage` because a mid-flow draft is transient — abandoning
 * it shouldn't resurrect stale data in a later, unrelated visit. Spec §5's
 * own wording for THIS store — "Filter state survives navigation back from
 * detail during the same browsing session" — matches `sessionStorage`'s
 * exact semantics literally (persists across reloads within one tab/
 * session, gone once that session ends), not `localStorage`'s (which would
 * resurrect last week's filters on a brand new visit, something the spec
 * never asks for). `giftWizardStore`'s precedent, not `locationStore`'s.
 *
 * Reset (§20.1 "Default state") is ONE action, not scattered per-field
 * resets — returns EXACTLY: Gifts tab, Haarlem, category=All, gift
 * type=All, full price range, sort=Recommended, no distance cap.
 *
 * ⚠️ Direct user bug fix, 2026-09-10: the default radius used to be 10km
 * (matching the original spec's §20.1 wording literally), but a fresh
 * visitor never explicitly chose that — the page silently hid every place
 * beyond 10km before they'd touched a single filter, which reads as
 * "missing results" rather than a deliberate choice. Defaulting to no cap
 * (`radiusKm: null`, already a real, handled value — "Within 25+ km" in
 * FiltersSheet.jsx, omitted from the API call entirely per useDiscover.js's
 * own `buildDiscoverParams`) means a first-time visitor sees everything;
 * radius stays a filter the visitor opts INTO, not one applied silently.
 *
 * "Near me" denied/unavailable (§20.1, DIS-05): this store never resets
 * `referencePoint` on its own — only an explicit `setReferencePoint()` call
 * (a SUCCESSFUL geolocation grant) or `reset()` ever changes it. A denial
 * simply never calls `setReferencePoint()`, so the prior point (Haarlem or
 * a previously-granted "Near me" point) stays active by construction —
 * never a silent fall-through to `{0,0}`.
 */
export const useDiscoverStore = create(
  persist(
    (set) => ({
      tab: 'gifts', // 'gifts' | 'places'
      search: '',
      // Review #9 — multi-select: [] = "All". Any-of semantics server-side.
      categories: [],
      // Review #9 — occasion system_keys (Give taxonomy), any-of. [] = any.
      occasions: [],
      // Second filter level (direct user request) — one or more
      // category_labels.id under the currently active main `category`.
      // Only meaningful while `category` is set; cleared whenever it
      // changes since a different main category has a different
      // subcategory set entirely.
      subcategories: [],
      // Ontdek filters (brief 1 Dec 2026, #7): subcategories left OUT of their own category ("all experiences except Workshops"; only
      // for a category without included ones, lib/discoverSubcategories.js) and the usage options ("Waar te gebruiken", [] = all).
      excludedSubcategories: [],
      usageOptions: [],
      giftType: null, // null = "All"
      priceMin: null, // cents, null = no floor
      priceMax: null, // cents, null = no ceiling
      sort: 'recommended', // 'recommended' | 'price_asc' | 'price_desc' | 'newest' | 'name_asc'
      radiusKm: null, // null = "25+ km"/no cap — direct user request, was 10 by default
      referencePoint: null, // { label, lat, lng } or a region / place selection (lib/regionSelection.js)
      defaultReferencePoint: null, // the whole active region (Regio Haarlem) — fetched once, reused by reset() without a new API call
      // 30 Nov 2026 region / place selection, derived from referencePoint (selectionIds): stable ids for other features
      // (Discover theme circles read areaId / cityId).
      areaIds: [],
      cityIds: [],
      areaId: null,
      cityId: null,

      setTab: (tab) => set({ tab }),
      setSearch: (search) => set({ search }),
      setCategories: (categories) => set({ categories, subcategories: [], excludedSubcategories: [] }),
      /**
       * Toggles one main category. Removing it also clears that category's
       * own subcategories (`subIdsOfCategory`, supplied by the caller since
       * the parent->children map lives in the fetched taxonomy, not here).
       */
      toggleCategory: (value, subIdsOfCategory = []) =>
        set((s) => {
          const on = s.categories.includes(value);
          return {
            categories: on ? s.categories.filter((c) => c !== value) : [...s.categories, value],
            subcategories: on ? s.subcategories.filter((id) => !subIdsOfCategory.includes(id)) : s.subcategories,
            excludedSubcategories: on ? s.excludedSubcategories.filter((id) => !subIdsOfCategory.includes(id)) : s.excludedSubcategories,
          };
        }),
      toggleOccasion: (key) =>
        set((s) => ({ occasions: s.occasions.includes(key) ? s.occasions.filter((x) => x !== key) : [...s.occasions, key] })),
      clearOccasions: () => set({ occasions: [] }),
      toggleSubcategory: (id) =>
        set((s) => ({
          subcategories: s.subcategories.includes(id)
            ? s.subcategories.filter((x) => x !== id)
            : [...s.subcategories, id],
        })),
      setSubcategorySelection: ({ include, exclude }) => set({ subcategories: include, excludedSubcategories: exclude }),
      setUsageOptions: (usageOptions) => set({ usageOptions }),
      /** The filter panel's "Toon ..." button: its draft refinements in one update (categories and location are not part of it). */
      applyRefinements: (draft) => set({
        subcategories: draft.subcategories, excludedSubcategories: draft.excludedSubcategories, usageOptions: draft.usageOptions,
        giftType: draft.giftType, priceMin: draft.priceMin, priceMax: draft.priceMax, occasions: draft.occasions, sort: draft.sort,
      }),
      setGiftType: (giftType) => set({ giftType }),
      setPriceRange: (priceMin, priceMax) => set({ priceMin, priceMax }),
      setSort: (sort) => set({ sort }),
      setRadiusKm: (radiusKm) => set({ radiusKm }),
      setReferencePoint: (referencePoint) => set({ referencePoint, ...selectionIds(referencePoint) }),

      /** Called once, on first load, by useEnsureDefaultReferenceLocation() below — never overwrites an already-set referencePoint (e.g. a "Near me" pick made before this resolves). */
      setDefaultReferencePoint: (point) =>
        set((s) => {
          const referencePoint = s.referencePoint ?? point;
          return { defaultReferencePoint: point, referencePoint, ...selectionIds(referencePoint) };
        }),

      // Brief 1 Dec 2026 (#2, 08): the applied location + distance are one central state (lib/appliedLocation.js), changed only in the
      // location selector; resetting the Discover filters keeps them.
      reset: () => {
        set({
          tab: 'gifts',
          search: '',
          categories: [],
          occasions: [],
          subcategories: [],
          excludedSubcategories: [],
          usageOptions: [],
          giftType: null,
          priceMin: null,
          priceMax: null,
          sort: 'recommended',
        });
      },
    }),
    {
      name: 'lg-discover-filters',
      storage: createJSONStorage(() => sessionStorage),
      // Direct user bug fix, 2026-09-11: a stray leftover search term and a
      // stale `radiusKm: 10` (this store's OLD default, before the "remove
      // the silent 10km cap" fix) kept reappearing after login — not
      // because anything re-applied them, but because zustand's `persist`
      // always prefers ALREADY-STORED sessionStorage data over the code's
      // current defaults on rehydration. Changing the default in code (or
      // fixing a stray-search bug elsewhere) never retroactively touches
      // sessionStorage a browser tab already wrote earlier that same
      // session — the old values just kept winning silently. `version` +
      // `migrate` is zustand's own real mechanism for this: any state
      // persisted under an older version is discarded here rather than
      // blindly trusted, so every fix above actually takes effect for a
      // tab that already had stale data, not just brand-new tabs.
      // Bumped to 2 for the new `subcategories` field (direct user request)
      // — same reasoning as the version-1 bump above, discard rather than
      // risk a stale persisted shape missing the new array entirely.
      // Bumped to 3 for Review #9 (categories[]/occasions[] replace `category`).
      // Bumped to 4 (30 Nov 2026): the default location became the whole region (a stored plain Haarlem point is dropped).
      version: 4,
      migrate: () => ({}), // discard anything from before the current version — the (default) merge leaves every field at the store's real current defaults
    }
  )
);
