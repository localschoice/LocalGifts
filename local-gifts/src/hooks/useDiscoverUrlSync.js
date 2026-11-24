'use client';

/**
 * Two-way sync between discoverStore's filter/sort/location state and the
 * URL's own query string — direct user instruction: a shared Discover link
 * carrying filters (e.g. ?category=eat_drink&sort=nearest) must open with
 * those filters already applied, not just whatever was last left in this
 * browser's own sessionStorage (discoverStore.js's existing persistence).
 *
 * Param names deliberately reuse the REAL backend API's own vocabulary
 * (useDiscover.js:buildDiscoverParams — `search`, `category`, `gift_type`,
 * `price_min`, `price_max`, `sort`, `radius_km`, `lat`, `lng`) rather than
 * inventing a parallel one, so the URL a user shares/bookmarks reads as the
 * same filters TASK 21's backend already understands, not a second vocabulary
 * to keep in sync by hand. `location_label` is the one addition — the human
 * label (e.g. "Haarlem"/"Current location") the API itself doesn't need but
 * the Location & Radius UI displays.
 *
 * Sequencing: hydrate-from-URL happens once, directly during this hook's
 * FIRST render — not inside a `useEffect` that calls setState, which would
 * trip react-hooks/set-state-in-effect and cost an extra render pass
 * anyway (React's own documented alternative — "adjusting state when a
 * prop changes" — applied here to a one-time mount hydration instead; see
 * DiscoverShell.jsx's own `pageState` for the same pattern already used in
 * this codebase). The write-back-to-URL effect is gated on `hydrated` so
 * it never fires with pre-hydration (stale/default) store values and
 * clobbers the very params the first step is about to apply.
 *
 * Only non-default values are written back, so the app's default state
 * keeps a plain, shareable `/discover` — no query string at all.
 */
import { useEffect, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useDiscoverStore } from '@/stores/discoverStore';

const DEFAULT_SORT = 'recommended';
// Direct user bug fix — discoverStore's own default changed from 10 to
// null (no cap); this must track it or a default-state visitor would get
// a spurious `?radius_km=` written into their URL on load.
const DEFAULT_RADIUS_KM = null;

export function useDiscoverUrlSync() {
  const store = useDiscoverStore();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [hydrated, setHydrated] = useState(false);

  // 1. Hydrate the store from the URL, once. A shared link's explicit
  // intent wins over whatever this browser's sessionStorage already had
  // for any param the URL actually carries; anything the URL doesn't
  // mention is left as-is (sessionStorage value, or the store's own
  // default). Adjusted directly during render (see this file's own header
  // comment) rather than in an effect.
  if (!hydrated) {
    const patch = {};
    if (searchParams.has('search')) patch.search = searchParams.get('search');
    if (searchParams.has('category')) patch.categories = (searchParams.get('category') || '').split(',').filter(Boolean);
    if (searchParams.has('occasion')) patch.occasions = (searchParams.get('occasion') || '').split(',').filter(Boolean);
    if (searchParams.has('subcategories')) {
      const raw = searchParams.get('subcategories');
      patch.subcategories = raw ? raw.split(',').filter(Boolean) : [];
    }
    if (searchParams.has('gift_type')) patch.giftType = searchParams.get('gift_type') || null;
    if (searchParams.has('price_min')) patch.priceMin = Number(searchParams.get('price_min'));
    if (searchParams.has('price_max')) patch.priceMax = Number(searchParams.get('price_max'));
    if (searchParams.has('sort')) patch.sort = searchParams.get('sort');
    if (searchParams.has('radius_km')) {
      const raw = searchParams.get('radius_km');
      patch.radiusKm = raw === '' ? null : Number(raw);
    }
    if (searchParams.has('lat') && searchParams.has('lng')) {
      patch.referencePoint = {
        label: searchParams.get('location_label') || 'Shared location',
        lat: Number(searchParams.get('lat')),
        lng: Number(searchParams.get('lng')),
      };
    }
    if (Object.keys(patch).length) useDiscoverStore.setState(patch);
    setHydrated(true);
  }

  // 2. Write the current filter state back into the URL whenever it
  // changes — router.replace (not push): a filter tweak isn't a distinct
  // history entry, so the browser's own Back button leaves Discover
  // entirely rather than undoing filters one at a time.
  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams();
    if (store.search) params.set('search', store.search);
    if (store.categories.length) params.set('category', store.categories.join(','));
    if (store.occasions.length) params.set('occasion', store.occasions.join(','));
    if (store.subcategories.length) params.set('subcategories', store.subcategories.join(','));
    if (store.giftType) params.set('gift_type', store.giftType);
    if (store.priceMin != null) params.set('price_min', String(store.priceMin));
    if (store.priceMax != null) params.set('price_max', String(store.priceMax));
    if (store.sort !== DEFAULT_SORT) params.set('sort', store.sort);
    if (store.radiusKm !== DEFAULT_RADIUS_KM) params.set('radius_km', store.radiusKm == null ? '' : String(store.radiusKm));
    if (store.referencePoint && store.referencePoint.label !== store.defaultReferencePoint?.label) {
      params.set('lat', String(store.referencePoint.lat));
      params.set('lng', String(store.referencePoint.lng));
      params.set('location_label', store.referencePoint.label);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hydrated,
    pathname,
    store.search,
    store.categories,
    store.occasions,
    store.subcategories,
    store.giftType,
    store.priceMin,
    store.priceMax,
    store.sort,
    store.radiusKm,
    store.referencePoint,
    store.defaultReferencePoint,
  ]);
}
