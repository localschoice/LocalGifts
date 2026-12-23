'use client';

/**
 * TASK 23 — Discover data hooks. Every param already real and
 * backend-verified (TASK 21, 29/29 checks) — this file only shapes the
 * React Query wiring around lgCustomerApi, no new API surface invented.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { usePreferencesQuery } from './useCustomerProfile';
import { useRegionsQuery } from './useRegions';
import { defaultRegionSelection, selectionParams, validateSelection } from '@/lib/regionSelection';
import { applyLocation, loadSavedLocation } from '@/lib/appliedLocation';
import { useGiveStore } from '@/stores/giveStore';
import { useWorld } from './useWorld';

/**
 * Fetches the real Haarlem reference point once and seeds the store's
 * `defaultReferencePoint` (+ `referencePoint`, if nothing else has already
 * set one — e.g. a "Near me" grant that raced ahead of this). Never
 * re-fetches once resolved — reset() reuses the cached value.
 *
 * UXUI pack §15 ("Profile") — direct user request: a signed-in customer's
 * own `preferred_city` (set on the new Preferences screen) now takes
 * priority over the generic Haarlem fallback, same "real customer data
 * wins, Haarlem is the honest fallback" posture the pack's own Home
 * chapter already establishes for location in general. A guest, or a
 * signed-in customer who hasn't set a preference, sees identical behavior
 * to before this — zero regression for the common case.
 */
// The regions data this page load already checked the applied selection against (module level: several components call the hook).
let checkedRegions = null;

/**
 * Brief 1 Dec 2026 (#2, 02): the applied location. First visit or no valid saved selection = the whole Haarlem Area with the existing
 * default distance ("25-50 km"); otherwise the last applied selection (this session's, else the one saved on the device), re-checked
 * against the current regions (a place / region switched off in Admin, a stale id): still-valid places are kept, else Haarlem again.
 * Geolocation is never requested here. If the regions cannot be loaded, the old Haarlem reference point is used.
 */
export function useEnsureDefaultReferenceLocation() {
  const defaultReferencePoint = useDiscoverStore((s) => s.defaultReferencePoint);
  const setDefaultReferencePoint = useDiscoverStore((s) => s.setDefaultReferencePoint);
  const { data: regions, isLoading: regionsLoading, isError: regionsError } = useRegionsQuery();

  useEffect(() => {
    if (regionsLoading) return undefined;
    const fallbackDefault = !regionsError ? defaultRegionSelection(regions) : null;
    if (fallbackDefault) {
      if (checkedRegions === regions) return undefined;
      checkedRegions = regions;
      const store = useDiscoverStore.getState();
      const saved = store.referencePoint ? null : loadSavedLocation();
      const candidate = store.referencePoint ?? saved?.point ?? null;
      const valid = validateSelection(candidate, regions);
      useDiscoverStore.setState({ defaultReferencePoint: fallbackDefault });
      const next = valid ?? fallbackDefault;
      const radius = valid ? (store.referencePoint ? store.radiusKm : saved?.radiusKm ?? null) : null;
      const same = JSON.stringify(next) === JSON.stringify(store.referencePoint) && JSON.stringify(next) === JSON.stringify(useGiveStore.getState().referencePoint);
      if (!same) applyLocation(next, radius);
      return undefined;
    }
    if (defaultReferencePoint) return undefined;

    // No regions (API not reachable): the old Haarlem reference point.
    let active = true;
    lgCustomerApi
      .referenceLocation()
      .then((res) => {
        if (!active) return;
        setDefaultReferencePoint({ label: res.data.label, lat: res.data.lat, lng: res.data.lng });
      })
      .catch(() => {}); // non-fatal — Discover still works with no reference point at all (distance_m stays null)
    return () => {
      active = false;
    };
  }, [defaultReferencePoint, setDefaultReferencePoint, regions, regionsLoading, regionsError]);
}

function buildDiscoverParams(store, page, limit) {
  const { tab, search, categories, occasions, subcategories, excludedSubcategories, usageOptions, giftType, priceMin, priceMax, sort, radiusKm, referencePoint } = store;
  const isGiftsTab = tab !== 'places';
  return {
    search: search || undefined,
    category: categories?.length ? categories.join(',') : undefined,
    occasion: occasions?.length ? occasions.join(',') : undefined,
    // Second filter level (direct user request) — only meaningful (and
    // only ever populated) alongside a selected main `category`; comma-
    // joined to match every other multi-value param this API already uses.
    subcategories: subcategories?.length ? subcategories.join(',') : undefined,
    // Ontdek filters (brief 1 Dec 2026, #7): subcategories left out of their own category, and the usage options (any-of).
    exclude_subcategories: excludedSubcategories?.length ? excludedSubcategories.join(',') : undefined,
    usage: usageOptions?.length ? usageOptions.join(',') : undefined,
    // Gift type/price are forwarded on BOTH tabs (spec §20.1): on Places,
    // the backend uses them to keep only Places with at least one eligible
    // matching Gift — they don't just vanish because the tab is Places.
    gift_type: giftType || undefined,
    price_min: priceMin ?? undefined,
    price_max: priceMax ?? undefined,
    // Gift-only sorts (newest, price) don't exist for Places (the backend
    // 400s on them) — a value left over from a Gifts session falls back to
    // 'recommended' for a Places request instead of erroring.
    sort: !isGiftsTab && !['recommended', 'nearest', 'name_asc'].includes(sort) ? 'recommended' : sort,
    lat: referencePoint?.lat ?? undefined,
    lng: referencePoint?.lng ?? undefined,
    radius_km: referencePoint ? (radiusKm ?? undefined) : undefined, // omit entirely = "25+ km", matches TASK 21's real "no cap" contract
    // 30 Nov 2026: a region / place selection filters on the business's region / place (area_ids / city_ids), lib/regionSelection.js
    ...selectionParams(referencePoint),
    page,
    limit,
  };
}

export function useDiscoverGifts(page = 1, limit = 20) {
  const store = useDiscoverStore();
  const params = buildDiscoverParams(store, page, limit);

  return useQuery({
    queryKey: ['discover-gifts', params],
    queryFn: ({ signal }) => lgCustomerApi.discoverGifts(params, { signal }).then((res) => res.data),
    placeholderData: (prev) => prev, // keep prior page's cards visible while the next page loads — no empty flash (§16)
  });
}

export function useDiscoverPlaces(page = 1, limit = 20) {
  const store = useDiscoverStore();
  const params = buildDiscoverParams(store, page, limit);

  return useQuery({
    queryKey: ['discover-places', params],
    queryFn: ({ signal }) => lgCustomerApi.discoverPlaces(params, { signal }).then((res) => res.data),
    placeholderData: (prev) => prev,
  });
}

/**
 * Discover §2's curated no-search browse rows ("Recommended for you" /
 * "New Gifts in [city]") — two small, separately-sorted previews rather
 * than the main paginated flat grid. Still honor the active
 * category/subcategory/giftType/price filters from the store (a filtered
 * browse is still a browse), just override `sort`/`page`/`limit` so each
 * row gets its own fixed-size, fixed-order slice. Only ever enabled while
 * the Gifts tab has no active search term (DiscoverShell's own gate).
 */
function useDiscoverGiftsPreview(sort, enabled, limit = 8) {
  const store = useDiscoverStore();
  const params = { ...buildDiscoverParams(store, 1, limit), sort };

  return useQuery({
    queryKey: ['discover-gifts-preview', sort, params],
    queryFn: ({ signal }) => lgCustomerApi.discoverGifts(params, { signal }).then((res) => res.data),
    enabled,
    placeholderData: (prev) => prev,
  });
}

/**
 * UXUI pack §15 ("Profile") — direct user request: "Recommended for you"
 * now actually reflects the customer's own saved `category_slugs`
 * preference, not just the generic deterministic ranking — a customer's
 * OWN active chip selection on Discover (`store.category`) still takes
 * priority (an explicit, in-the-moment choice beats a background default);
 * the preference only fills in when nothing is already selected. A guest,
 * or a customer who hasn't picked any interests, sees identical behavior
 * to before this (no category filter — `pickGiftSortFn('recommended')`'s
 * own deterministic rating/distance chain, untouched). Deliberately NOT
 * applied to the "Newest" preview row — that one's meant to stay a
 * neutral, unbiased chronological feed.
 */
export function useDiscoverRecommendedPreview(enabled, limit = 8) {
  const store = useDiscoverStore();
  const { data: savedPreferences } = usePreferencesQuery();
  // LocalGifts for Kids: no personal ranking in the Kids world (brief section 4), so the adult's saved interests are not applied there.
  const { kids } = useWorld();
  const preferences = kids ? null : savedPreferences;
  // Review #19: the customer's saved interests (what they like to RECEIVE) —
  // every category they picked (not just the first), narrowed to the
  // subcategories they chose. Only used while no category chip is active.
  const noChipActive = !store.categories?.length;
  const preferredCategories = noChipActive && preferences?.category_slugs?.length ? preferences.category_slugs.join(',') : undefined;
  const preferredSubcategories = noChipActive && !store.subcategories?.length && preferences?.receive_subcategory_ids?.length ? preferences.receive_subcategory_ids.join(',') : undefined;

  const params = {
    ...buildDiscoverParams(store, 1, limit),
    sort: 'recommended',
    category: store.categories?.length ? store.categories.join(',') : preferredCategories,
    subcategories: preferredSubcategories ?? buildDiscoverParams(store, 1, limit).subcategories,
  };

  return useQuery({
    queryKey: ['discover-gifts-preview', 'recommended', params],
    queryFn: async ({ signal }) => {
      const first = (await lgCustomerApi.discoverGifts(params, { signal })).data;
      // A very narrow subcategory pick can match nothing nearby: fall back to
      // their categories alone rather than showing an empty "for you" row.
      if (preferredSubcategories && !first.gifts?.length) {
        return (await lgCustomerApi.discoverGifts({ ...params, subcategories: undefined }, { signal })).data;
      }
      return first;
    },
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useDiscoverNewestPreview(enabled, limit = 8) {
  return useDiscoverGiftsPreview('newest', enabled, limit);
}

/**
 * Review #9 — live result count for the Filters sheet's "Show results (N)"
 * button. Same params/endpoint as the real list (limit 1, only `total` is
 * read), so the number always equals what the list will show.
 */
export function useDiscoverCount(draft = null) {
  const live = useDiscoverStore();
  // The filter panel passes its unapplied draft, so the button shows the count of what applying would show (brief 1 Dec 2026, #7).
  const store = draft ? { ...live, ...draft } : live;
  const isGifts = store.tab !== 'places';
  const params = buildDiscoverParams(store, 1, 1);
  const query = useQuery({
    queryKey: ['discover-count', isGifts ? 'gifts' : 'places', params],
    queryFn: ({ signal }) => (isGifts ? lgCustomerApi.discoverGifts(params, { signal }) : lgCustomerApi.discoverPlaces(params, { signal })).then((res) => res.data.total),
    placeholderData: (prev) => prev,
  });
  return query.data ?? null;
}
