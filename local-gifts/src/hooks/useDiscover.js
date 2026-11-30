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
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { usePreferencesQuery } from './useCustomerProfile';
import { useRegionsQuery } from './useRegions';
import { defaultRegionSelection, findPlace, isPlaceSelectable, placesSelection, selectionParams } from '@/lib/regionSelection';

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
export function useEnsureDefaultReferenceLocation() {
  const defaultReferencePoint = useDiscoverStore((s) => s.defaultReferencePoint);
  const setDefaultReferencePoint = useDiscoverStore((s) => s.setDefaultReferencePoint);
  const { session } = useCustomerAuth();
  const { data: preferences, isLoading: preferencesLoading } = usePreferencesQuery();
  // 30 Nov 2026 (nationwide regions): the default is the whole active region ("Regio Haarlem" in the header); a signed-in customer's
  // preferred place (when it lies in an active region) is that one place.
  const { data: regions, isLoading: regionsLoading, isError: regionsError } = useRegionsQuery();

  useEffect(() => {
    if (defaultReferencePoint) return;
    // A signed-in customer's own preference, once it resolves, wins — wait
    // for it rather than racing (which would otherwise flash the generic
    // default for a beat, then jump to their real preferred city).
    if (session && preferencesLoading) return;
    if (regionsLoading) return;

    const preferredCity = preferences?.preferred_city;
    const preferred = preferredCity?.id ? findPlace(regions, preferredCity.id) : null;
    if (preferred && isPlaceSelectable(preferred.region, preferred.place)) {
      setDefaultReferencePoint(placesSelection([{ ...preferred.place, areaId: preferred.region.id }], regions));
      return;
    }
    const regionDefault = !regionsError ? defaultRegionSelection(regions) : null;
    if (regionDefault?.lat != null) {
      setDefaultReferencePoint(regionDefault);
      return;
    }
    if (preferredCity?.coordinates?.lat != null && preferredCity?.coordinates?.lng != null) {
      setDefaultReferencePoint({ label: preferredCity.name, lat: preferredCity.coordinates.lat, lng: preferredCity.coordinates.lng });
      return;
    }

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
  }, [defaultReferencePoint, setDefaultReferencePoint, session, preferencesLoading, preferences, regions, regionsLoading, regionsError]);
}

function buildDiscoverParams(store, page, limit) {
  const { tab, search, categories, occasions, subcategories, giftType, priceMin, priceMax, sort, radiusKm, referencePoint } = store;
  const isGiftsTab = tab !== 'places';
  return {
    search: search || undefined,
    category: categories?.length ? categories.join(',') : undefined,
    occasion: occasions?.length ? occasions.join(',') : undefined,
    // Second filter level (direct user request) — only meaningful (and
    // only ever populated) alongside a selected main `category`; comma-
    // joined to match every other multi-value param this API already uses.
    subcategories: subcategories?.length ? subcategories.join(',') : undefined,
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
    queryFn: () => lgCustomerApi.discoverGifts(params).then((res) => res.data),
    placeholderData: (prev) => prev, // keep prior page's cards visible while the next page loads — no empty flash (§16)
  });
}

export function useDiscoverPlaces(page = 1, limit = 20) {
  const store = useDiscoverStore();
  const params = buildDiscoverParams(store, page, limit);

  return useQuery({
    queryKey: ['discover-places', params],
    queryFn: () => lgCustomerApi.discoverPlaces(params).then((res) => res.data),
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
    queryFn: () => lgCustomerApi.discoverGifts(params).then((res) => res.data),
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
  const { data: preferences } = usePreferencesQuery();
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
    queryFn: async () => {
      const first = (await lgCustomerApi.discoverGifts(params)).data;
      // A very narrow subcategory pick can match nothing nearby: fall back to
      // their categories alone rather than showing an empty "for you" row.
      if (preferredSubcategories && !first.gifts?.length) {
        return (await lgCustomerApi.discoverGifts({ ...params, subcategories: undefined })).data;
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
export function useDiscoverCount() {
  const store = useDiscoverStore();
  const isGifts = store.tab !== 'places';
  const params = buildDiscoverParams(store, 1, 1);
  const query = useQuery({
    queryKey: ['discover-count', isGifts ? 'gifts' : 'places', params],
    queryFn: () => (isGifts ? lgCustomerApi.discoverGifts(params) : lgCustomerApi.discoverPlaces(params)).then((res) => res.data.total),
    placeholderData: (prev) => prev,
  });
  return query.data ?? null;
}
