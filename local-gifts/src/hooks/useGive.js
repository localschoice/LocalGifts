'use client';

/**
 * TASK 4 — Give data hooks. Mirrors src/hooks/useDiscover.js's own
 * `useEnsureDefaultReferenceLocation` shape exactly (same `GET
 * /api/lg/reference-location` call, same non-clobbering seed pattern) —
 * against `giveStore`, not `discoverStore` (Give is its own store, see
 * giveStore.js's header comment for why).
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useGiveStore } from '@/stores/giveStore';
import { systemKeyForTaxonomyId } from '@/lib/giveTaxonomyResolve';
import { GIVE2_REFINE_GROUPS } from '@/lib/constants/give';
import { useRegionsQuery } from './useRegions';
import { defaultRegionSelection, selectionParams } from '@/lib/regionSelection';

/**
 * Fetches the real Haarlem reference point once and seeds the store's
 * `defaultReferencePoint` (+ `referencePoint`, if nothing else has already
 * set one). Never re-fetches once resolved.
 */
export function useEnsureDefaultGiveReferenceLocation() {
  const defaultReferencePoint = useGiveStore((s) => s.defaultReferencePoint);
  const setDefaultReferencePoint = useGiveStore((s) => s.setDefaultReferencePoint);
  // 30 Nov 2026 (nationwide regions): the default is the whole active region (Regio Haarlem), as in the header.
  const { data: regions, isLoading: regionsLoading, isError: regionsError } = useRegionsQuery();

  useEffect(() => {
    if (defaultReferencePoint) return;
    if (regionsLoading) return;
    const regionDefault = !regionsError ? defaultRegionSelection(regions) : null;
    if (regionDefault?.lat != null) {
      setDefaultReferencePoint(regionDefault);
      return;
    }
    let active = true;
    lgCustomerApi
      .referenceLocation()
      .then((res) => {
        if (!active) return;
        setDefaultReferencePoint({ label: res.data.label, lat: res.data.lat, lng: res.data.lng });
      })
      .catch(() => {}); // non-fatal — Step 1 still works with no reference point shown yet
    return () => {
      active = false;
    };
  }, [defaultReferencePoint, setDefaultReferencePoint, regions, regionsLoading, regionsError]);
}

/**
 * Give's taxonomy (Categories/Preferences/Occasions) — real, backend-verified
 * (TASK 1, `GET /api/lg/give/taxonomy`). Step 1 only needs `occasions`
 * today; `categories`/`preferences` come along for Step 2 (later task) to
 * reuse this same hook/cache entry rather than fetching twice.
 *
 * `staleTime` matches the CMS fetch's own reasoning in
 * LocalizationProvider.jsx — real content that doesn't change every
 * second, no need to refetch on every navigation within a session.
 */
export function useGiveTaxonomy() {
  return useQuery({
    queryKey: ['give-taxonomy'],
    queryFn: () => lgCustomerApi.giveTaxonomy().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * TASK 5 — 2A "Find a place" search. `search` is the debounced/committed
 * text (caller owns the debounce, same split DiscoverShell.jsx's own
 * search input already established); `lat`/`lng` come from the store's
 * already-resolved `referencePoint` — this hook never resolves location
 * itself (spec §2: opening place search never changes the active location).
 * Enabled once a reference point exists — an empty `search` is a valid,
 * real query ("Places nearby" with no filter), not a reason to skip
 * fetching.
 */
export function useGivePlaces({ search, lat, lng }) {
  return useQuery({
    queryKey: ['give-places', search, lat, lng],
    queryFn: () => lgCustomerApi.givePlaces({ search: search || undefined, lat, lng }).then((res) => res.data),
    enabled: lat != null && lng != null,
    placeholderData: (previous) => previous, // keep the last list visible while a new search resolves — spec §10, never collapse to blank
  });
}

// ─── TASK 6 — Results ───────────────────────────────────────────────────────

/**
 * `GET /api/lg/give/results` (TASK 3) resolves `category`/`preferences`/
 * `occasion` by taxonomy `system_key` — but `giveStore` stores their real
 * `give_taxonomy_items.id` (uuid, per TASK 1/5's own design: "Store and
 * submit immutable IDs/system keys, not translated labels" internally,
 * uuid is the actual FK). Sending a uuid where the endpoint expects a
 * system_key would 400 with "unknown category" (confirmed by reading
 * `lg.give.results.service.js:resolveTaxonomyKeys` before writing this —
 * it does a strict `system_key IN (...)` lookup, a uuid never matches).
 * This resolves store ids back to system_keys using the already-fetched
 * taxonomy payload — no second lookup table, no guessed enum.
 *
 * (TASK 8 — `systemKeyForTaxonomyId` moved to `lib/giveTaxonomyResolve.js`,
 * shared with `useGiveUrlSync.js`, which also needs the reverse
 * direction — imported above, not redefined here.)
 */

/**
 * The new 5-step wizard's own Results fetch (UXUI pack §3B, `GET
 * /api/lg/give/results-by-category`) — genuinely different params from
 * `buildGiveResultsParams()` above: no `route`/`category`/`preferences`/
 * `selected_place_id` at all (this flow never asks for a category or a
 * specific place), just budget/occasion/wishes/location. A separate
 * builder rather than overloading the old one with branches for a shape
 * it was never designed around.
 */
export function buildGiveResultsByCategoryParams(store, taxonomy) {
  return {
    budget: store.budget,
    occasion: systemKeyForTaxonomyId(taxonomy, store.occasion) || undefined,
    wishes: store.wishes.length ? store.wishes.join(',') : undefined,
    attributes: store.attributes?.length ? store.attributes.join(',') : undefined,
    lat: store.referencePoint?.lat ?? undefined,
    lng: store.referencePoint?.lng ?? undefined,
    ...selectionParams(store.referencePoint), // 30 Nov 2026 region / place selection
    radius_km: store.radiusKm ?? undefined,
  };
}

export function useGiveResultsByCategory(store, taxonomy, extraEnabled = true) {
  const params = buildGiveResultsByCategoryParams(store, taxonomy);
  return useQuery({
    queryKey: ['give-results-by-category', params],
    queryFn: () => lgCustomerApi.giveResultsByCategory(params).then((res) => res.data),
    enabled: !!store.budget && !!taxonomy && extraEnabled,
    staleTime: 60 * 1000,
  });
}

// ─── #52 Give 2.0 - GET /api/lg/give/match ──────────────────────────────────

/** Attribute ids of one Give refinement group, read live from the admin-managed taxonomy. */
export function attributeIdsForGroup(taxonomy, attrGroupKey) {
  const group = (taxonomy?.attribute_groups ?? []).find((g) => g.system_key === attrGroupKey);
  return (group?.attributes ?? []).map((a) => a.id);
}

export function buildGiveMatchParams(store, taxonomy) {
  const selected = new Set(store.attributes ?? []);
  const refine = {};
  for (const g of GIVE2_REFINE_GROUPS) {
    const ids = attributeIdsForGroup(taxonomy, g.attrGroup).filter((id) => selected.has(id));
    if (ids.length) refine[g.param] = ids.join(',');
  }
  const budget = store.budgetUnlimited
    ? { budget: 'unlimited' }
    : store.budgetMaxCents != null
      ? { budget_max_cents: store.budgetMaxCents }
      : store.budgetBand
        ? { budget_band: store.budgetBand }
        : {};
  return {
    ...budget,
    goal: store.goal || undefined,
    wish: store.goalWish || undefined,
    outcomes: !store.surpriseMe && store.wishes.length ? store.wishes.join(',') : undefined,
    surprise: store.surpriseMe ? '1' : undefined,
    relationship: store.recipientRelationship || undefined,
    gift_type: store.giftType?.length ? store.giftType.join(',') : undefined,
    ...refine,
    lat: store.referencePoint?.lat ?? undefined,
    lng: store.referencePoint?.lng ?? undefined,
    ...selectionParams(store.referencePoint), // 30 Nov 2026 region / place selection
    radius_km: store.radiusKm ?? undefined,
  };
}

export function hasGiveBudget(store) {
  return Boolean(store.budgetBand || store.budgetMaxCents || store.budgetUnlimited);
}

export function useGiveMatch(store, taxonomy, extraEnabled = true) {
  const params = buildGiveMatchParams(store, taxonomy);
  return useQuery({
    queryKey: ['give-match', params],
    queryFn: () => lgCustomerApi.giveMatch(params).then((res) => res.data),
    enabled: hasGiveBudget(store) && !!taxonomy && extraEnabled,
    staleTime: 60 * 1000,
  });
}
