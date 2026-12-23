'use client';

/**
 * TASK 23, Parts B/C/D — the shared Discover shell (mocks 001/001B/001C),
 * used by all three tab routes (/discover, /discover/places,
 * /discover/search) — one component, not three near-duplicates, since all
 * three are genuinely the same UI differing only in active tab / initial
 * search-input focus (confirmed against the real mocks: 001C is the exact
 * same layout as 001, just with the search bar filled and an X to clear).
 *
 * Pagination: "Load more" (not numbered pages) — mock 001 shows no pager
 * UI at all (the grid simply continues, cut off by screen height before
 * the bottom nav), and a mobile-first "Load more" button is the natural
 * fit. Appends page N+1 to the SAME already-rendered list — never
 * re-fetches/replaces page 1 — so TASK 21's stable id-tie-broken ordering
 * is never disturbed mid-scroll.
 */
import { useState, useEffect, useRef, Suspense } from 'react';
import { categoryAccent } from '@/lib/categoryColors';
import { groupState, selectAll, tapChip } from '@/lib/discoverSubcategories';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search, MapPin, SlidersHorizontal, X, ChevronDown, PackageSearch,
  ArrowUpDown, Utensils, Ticket, ShoppingBag, Flower2, ChevronRight, Info, Check,
} from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import {
  useDiscoverGifts, useDiscoverPlaces, useEnsureDefaultReferenceLocation,
  useDiscoverRecommendedPreview, useDiscoverNewestPreview,
} from '@/hooks/useDiscover';
import { useDiscoverUrlSync } from '@/hooks/useDiscoverUrlSync';
import { useBrowsableCategories, useCategorySubGroups } from '@/hooks/useMainCategories';
import { usePreferencesQuery } from '@/hooks/useCustomerProfile';
import { DiscoverTabs } from './DiscoverTabs';
import { GiftCard } from './GiftCard';
import { LgCardPromoTile } from './LgCardPromoTile';
import { PlaceCard } from './PlaceCard';
import { ThemeCircles } from './ThemeCircles';
import { ChoiceHelpEntry } from '@/components/voorjou/ChoiceHelp';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { selectionDisplayLabel } from '@/lib/headerLocation';
import { isAreaSelection } from '@/lib/regionSelection';
import { LG_CARD_ENABLED } from '@/lib/featureFlags';
import { useWorld } from '@/hooks/useWorld';

// 'newest' only ever appears for the Gifts tab (useDiscover.js's own
// buildDiscoverParams falls it back to 'recommended' on Places) — the
// inline sort dropdown below only lists it while `isGifts` is true.
const SORT_LABELS = {
  recommended: 'Recommended',
  nearest: 'Nearest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  newest: 'Newest',
  name_asc: 'A–Z',
};
// Review #9 — gift-only sorts; Places can only sort Recommended / A–Z.
const GIFT_ONLY_SORTS = ['price_asc', 'price_desc', 'newest'];
// Decorative icon badge only — real name/image for each quick-filter chip
// now come from the live admin-managed taxonomy (`useBrowsableCategories`),
// not a hardcoded value/label/image set. Keyed by the legacy
// `gifts.category` value each admin category resolves to.
const QUICK_CATEGORY_ICONS = {
  shops: ShoppingBag,
  eat_drink: Utensils,
  experiences: Ticket,
  services_care: Flower2,
};

// Ontdek categories & subcategories (client brief 1 Dec 2026, #7): one accent per category (lib/categoryColors.js CATEGORY_ACCENTS), set as
// the CSS variable --cat on each tile / row. Selected = dark label, accent icon + checkmark, 1 px accent border, 9% accent mixed with the
// page background; unselected = accent icon, dark label, page background, light-grey border. A selected subcategory uses the same tint with
// a darker (dark mode: lighter) shade of the accent as its label. No removable category / distance badges any more (duplicates).
const SEL_BG = 'border-[color:var(--cat)] bg-[color-mix(in_srgb,var(--cat)_9%,var(--background))]';
const SEL_LABEL = 'text-[color-mix(in_srgb,var(--cat)_62%,black)] dark:text-[color-mix(in_srgb,var(--cat)_65%,white)]';
const catStyle = (giftCategory) => ({ '--cat': categoryAccent(giftCategory) });

// Responsive card grid — 2 columns on mobile up to 5 on large desktop
// screens, matched exactly by GiftCard/PlaceCard's own `sizes` attribute
// below so Next/Image never fetches a bigger asset than it renders. Shared
// as one class string (GRID_COLS) between the skeleton and the real grid
// so loading and loaded states never visibly reflow column count.
const GRID_COLS = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-5';

// Review-doc item 6 ("LG Card") — a sentinel object (never a real gift/
// place id) spliced into the render-only `displayItems` array below, so
// the grid's existing `key={item.id}`/`isGifts ? <GiftCard/> : ...` map
// can recognize and render the promo tile with one extra branch, not a
// second rendering path.
const LG_CARD_PROMO_SENTINEL = { id: '__lg_card_promo__' };

// Hides the scrollbar on the horizontal chip rails below (category/filter
// chips) — a real horizontal-scroll affordance still works with touch/
// trackpad/arrow keys, it just doesn't show a visible scrollbar track,
// matching the mobile-app feel the rest of this shell is going for.
// Direct user bug fix — this used to bleed to the edges via a `-mx-4`
// negative margin, meant to be cancelled out by an ancestor's own `px-4`.
// No ancestor here actually has that padding (every other row in this
// shell applies its own `px-4` directly, same as this rail now does), so
// the negative margin genuinely pushed content 16px past the page's true
// bounds on each side — a real horizontal-overflow bug, not a styling
// choice, and the actual cause of the unwanted horizontal scrollbar on the
// whole shell (see the CustomerShellLayout comment for the vertical half
// of this same class of bug).
// Direct user bug fix (2026-09-15): the active category pill's `ring-2
// ring-offset-2` (a box-shadow) bleeds ~4px outside the button's own box —
// a well-known CSS gotcha, that bleed gets clipped by ANY ancestor with
// non-visible overflow, and `overflow-x-auto` here forces `overflow-y` to
// compute to `auto` too (the spec ties the two axes together once either
// is non-`visible`), so this rail was clipping the ring vertically. `pb-1`
// gave the bottom just enough room; the top had none at all, cutting the
// ring off exactly as reported. `py-1.5` gives both edges equal, sufficient
// clearance.
const SCROLL_RAIL = 'flex gap-1.5 overflow-x-auto px-4 py-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

// Debounce the search input before it reaches the store — store.search
// drives a real API call (useDiscover.js) AND the URL sync effect
// (useDiscoverUrlSync.js) on every change, so committing it per keystroke
// would fire a request (and a router.replace) per character typed.
const SEARCH_DEBOUNCE_MS = 400;

// Direct user bug fix — the old skeleton was a loose stack of plain gray
// blocks with no card chrome, so it looked nothing like the real
// GiftCard/PlaceCard it's standing in for (rounded-2xl card, shadow, ring,
// content padded inside one box) — a jarring mismatch the instant real
// content swapped in. Now shaped like an actual (empty) card, matching
// GiftCard/PlaceCard's own structure line for line — image area, then a
// padded content block with title/subtitle/rating/price-width lines.
function GridSkeleton() {
  return (
    <div className={`${GRID_COLS} px-4`}>
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5">
          <Skeleton className="aspect-square w-full rounded-none" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-3.5 w-4/5 rounded-full" />
            <Skeleton className="h-3 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-2/5 rounded-full" />
            <Skeleton className="h-4 w-1/3 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

// Small, self-contained "why" popover for the Recommended row's info icon —
// opens on hover (desktop) AND on click/tap (touch has no hover event at
// all, so click can't just be a fallback, both need to genuinely work) via
// one shared `open` state, dismissed on outside click/Escape/mouse-leave.
// No shared Tooltip/Popover component exists anywhere in this app yet
// (checked components/ui/ first) — small enough to not justify adding one
// for this single use site.
// Shown whenever a search finds nothing. With a location it says WHERE and HOW FAR we looked, so an empty list is never silent
// (direct user report: choosing Lahore showed a blank page with no explanation).
const WIDE_AREA_KM = 50;
function NoGiftsNearby({ city, km, t, noun = 'Gifts', onClear }) {
  const { kids, href } = useWorld();
  const located = Boolean(city) && km != null;
  if (kids) {
    // Kids (brief P02): the client's copy; "Probeer een andere keuze" clears only the visitor's own filters, the server keeps the
    // Kids safety rules whatever is chosen. Or choose another region.
    return (
      <div role="status" data-testid="discover-empty" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <div className="flex size-20 items-center justify-center rounded-full bg-accent">
          <PackageSearch className="size-9 text-primary" aria-hidden="true" />
        </div>
        <p className="text-lg font-bold">{t('kids.discover.empty', "We haven't found any matching ideas yet.")}</p>
        {onClear && <Button onClick={onClear} className="mt-1 rounded-full px-6" data-testid="discover-empty-reset">{t('kids.discover.reset', 'Try another choice')}</Button>}
        <Link href={href('/discover/location')} className="text-sm font-medium text-[var(--primary-text)] underline underline-offset-2">{t('kids.common.other_region', 'Choose another region')}</Link>
      </div>
    );
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      role="status"
      data-testid="discover-empty"
      className="flex flex-col items-center gap-3 px-6 py-16 text-center"
    >
      <div className="flex size-20 items-center justify-center rounded-full bg-accent">
        <PackageSearch className="size-9 text-primary" aria-hidden="true" />
      </div>
      <p className="text-lg font-bold">
        {located ? t('discover.empty_near_title', 'No gifts near {city}').replace('{city}', city) : t('discover.empty_title', 'No {noun} found').replace('{noun}', noun)}
      </p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {located
          ? t('discover.empty_near_body', "We couldn't find any gifts within {km} km of {city}. Try another location or a wider area.").replace('{km}', km).replace('{city}', city)
          : t('discover.empty_body', 'Try a larger distance or remove a filter.')}
      </p>
      {onClear && <Button onClick={onClear} className="mt-1 rounded-full px-6">{t('discover.clear_filters', 'Clear filters')}</Button>}
      <Link href="/discover/location" className="text-sm font-medium text-primary underline underline-offset-2">{t('discover.change_location', 'Change location')}</Link>
    </motion.div>
  );
}

function InfoPopover({ label, text }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocPointerDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Info className="size-4" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="tooltip"
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute left-1/2 top-full z-20 mt-2 w-56 -translate-x-1/2 rounded-xl bg-foreground px-3 py-2 text-xs leading-relaxed text-background shadow-xl"
          >
            {text}
            <span aria-hidden="true" className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rotate-45 bg-foreground" />
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  );
}

// Discover §2's no-search curated browse rows ("Recommended for you" /
// "New Gifts in [city]", UXUI pack mock screen 001) — same `GiftCard` grid
// shape HomeScreen.jsx's own "Popular Gifts" section already uses, just
// capped to one preview page each rather than the full paginated grid.
// "See all" isn't a real navigation (it's already on /discover) — it sets
// the shared sort and flips the page into its normal flat-grid view, same
// results the row is a preview of.
function CuratedGiftRow({ title, gifts, isLoading, onSeeAll, t, infoLabel, infoText, total = null, testId }) {
  if (!isLoading && !gifts?.length) return null;
  return (
    <section className="space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between px-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-bold">{title}</h2>
          {infoText && <InfoPopover label={infoLabel} text={infoText} />}
        </div>
        {onSeeAll && (
          <button type="button" onClick={onSeeAll} data-testid={testId ? `${testId}-see-all` : undefined} className="flex items-center gap-0.5 text-sm font-semibold text-primary">
            {total != null ? t('od.see_all_count', 'View all ({count})').replace('{count}', total) : t('od.see_all', 'View all')} <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {isLoading ? (
        <div className={`${GRID_COLS} px-4`}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5">
              <Skeleton className="aspect-square w-full rounded-none" />
              <div className="space-y-2 p-3">
                <Skeleton className="h-3.5 w-4/5 rounded-full" />
                <Skeleton className="h-3 w-1/2 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`${GRID_COLS} px-4`}>
          {gifts.map((gift) => <GiftCard key={gift.id} gift={gift} />)}
        </div>
      )}
    </section>
  );
}

/**
 * Public export — wraps the real shell in Suspense because
 * useDiscoverUrlSync() (below) reads useSearchParams(), which Next.js
 * requires a Suspense ancestor for (it CSRs up to the nearest boundary
 * during static generation otherwise). Kept here, once, rather than
 * repeated in all three page.js callers.
 */
export function DiscoverShell(props) {
  return (
    <Suspense fallback={<GridSkeleton />}>
      <DiscoverShellInner {...props} />
    </Suspense>
  );
}

function DiscoverShellInner({ initialTab, autoFocusSearch = false }) {
  const router = useRouter();
  const { t } = useLocalization();
  // Kids world (brief P02): same screen, links kept in /kids, the client's copy, no LG Card tile, no personal choice-help questions
  // (Haarlem pilot) and no "based on your preferences" explanation; results come from the server's Kids catalogue (world=kids).
  const { kids, href } = useWorld();
  const store = useDiscoverStore();
  const setTab = useDiscoverStore((s) => s.setTab);
  const setSearch = useDiscoverStore((s) => s.setSearch);
  const setSort = useDiscoverStore((s) => s.setSort);
  const setSubcategorySelection = useDiscoverStore((s) => s.setSubcategorySelection);
  const reset = useDiscoverStore((s) => s.reset);
  const [sortOpen, setSortOpen] = useState(false);
  const { groups: subGroups, subIdsOf } = useCategorySubGroups(store.categories);
  // A chip narrows its own category; "Alles" restores it (lib/discoverSubcategories.js). Categories are independent.
  const pickChip = (group, id) => setSubcategorySelection(tapChip(group.subs.map((x) => x.id), store.subcategories, store.excludedSubcategories, id));
  const pickAll = (group) => setSubcategorySelection(selectAll(group.subs.map((x) => x.id), store.subcategories, store.excludedSubcategories));
  // Panel refinements outside the visible rows (type, price, usage, occasion): a small count on the Filters button instead of badges.
  const refinementCount = (store.giftType ? 1 : 0) + (store.priceMin != null || store.priceMax != null ? 1 : 0) + (store.usageOptions?.length ? 1 : 0) + (store.occasions?.length ? 1 : 0);
  const { data: browsableCategories, isLoading: categoriesLoading } = useBrowsableCategories();

  useEnsureDefaultReferenceLocation();
  useDiscoverUrlSync();

  // Brief 1 Dec 2026 (#2): geolocation is never requested automatically and the location is one central state (the selector); "Nearest"
  // sorts by the distance to the nearest selected place.
  function selectSort(value) {
    setSort(value);
    setSortOpen(false);
  }

  // Debounced search: the input's own displayed value updates instantly
  // (searchInput, local state) so typing never feels laggy; the committed
  // value that actually drives the query/URL (store.search) only updates
  // SEARCH_DEBOUNCE_MS after the user stops typing. Kept in sync the other
  // direction too — store.search can change from outside this input (URL
  // hydration on load, the "×" clear-filter chip, Reset in Filters) and
  // the visible input must reflect that immediately, not just its own edits.
  // Held as one state object — {value, lastStoreSearch} — rather than a
  // ref, because refs can't be read/written during render (react-hooks/refs).
  // `lastStoreSearch` tracks what store.search was the last time this
  // synced, so an EXTERNAL change to it (URL hydration, the "×"
  // clear-filter chip, Reset) can be told apart from this input's own
  // debounce commit landing — both change store.search, but only the
  // external kind needs to overwrite what the user is actively typing.
  const [searchState, setSearchState] = useState({ value: store.search, lastStoreSearch: store.search });
  const searchDebounceRef = useRef(null);

  if (store.search !== searchState.lastStoreSearch) {
    setSearchState({ value: store.search, lastStoreSearch: store.search });
  }

  const searchInput = searchState.value;

  useEffect(() => () => clearTimeout(searchDebounceRef.current), []);

  function handleSearchInputChange(value) {
    setSearchState({ value, lastStoreSearch: searchState.lastStoreSearch });
    clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => setSearch(value), SEARCH_DEBOUNCE_MS);
  }

  function clearSearchInput() {
    clearTimeout(searchDebounceRef.current);
    setSearchState({ value: '', lastStoreSearch: searchState.lastStoreSearch });
    setSearch('');
  }

  // Land on the tab this route represents (Gifts/Places), without
  // clobbering a tab the user already switched to via the in-page tabs.
  useEffect(() => {
    if (initialTab) setTab(initialTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab]);

  const isGifts = store.tab === 'gifts';
  const noun = isGifts ? t('discover.tabs.gifts', 'Gifts') : t('discover.tabs.places', 'Places');

  // Discover §2's no-search curated browse state (mock screen 001) — once a
  // search term is entered, or the visitor taps "View all" on either row,
  // this gives way to the normal flat/paginated grid below. Reset back to
  // curated the moment search is cleared again — adjusted during render
  // (this file's own established pattern, e.g. `pageState` above) rather
  // than an effect that would just call setState synchronously anyway.
  const inCuratableState = isGifts && !store.search;
  const [browseAllState, setBrowseAllState] = useState({ inCuratableState, browseAllGifts: false });
  if (browseAllState.inCuratableState !== inCuratableState) {
    setBrowseAllState({ inCuratableState, browseAllGifts: inCuratableState ? browseAllState.browseAllGifts : false });
  }
  const browseAllGifts = browseAllState.browseAllGifts;
  const setBrowseAllGifts = (value) => setBrowseAllState((prev) => ({ ...prev, browseAllGifts: value }));
  const showCuratedBrowse = inCuratableState && !browseAllGifts;
  // Direct user request — capped to 3 (plain left-aligned grid, same as
  // every other result grid in this shell; an earlier centered-row
  // treatment was tried and explicitly rejected — "looks bad").
  const recommendedPreview = useDiscoverRecommendedPreview(showCuratedBrowse, 3);
  const newestPreview = useDiscoverNewestPreview(showCuratedBrowse, 8);
  const cityLabel = selectionDisplayLabel(store.referencePoint, t) ?? selectionDisplayLabel(store.defaultReferencePoint, t);
  // "25-50 km" (no radius picked) really means up to 50 km (the backend's wider-area default), so that is what the empty state names.
  // A region / place selection has no wide-area cap (30 Nov 2026): only an explicitly chosen radius is named then.
  const searchRadiusKm = store.referencePoint ? (store.radiusKm ?? (isAreaSelection(store.referencePoint) ? null : WIDE_AREA_KM)) : null;
  const curatedEmpty = showCuratedBrowse && !recommendedPreview.isLoading && !newestPreview.isLoading
    && !recommendedPreview.isError && !newestPreview.isError
    && (recommendedPreview.data?.gifts ?? []).length === 0 && (newestPreview.data?.gifts ?? []).length === 0;

  // Direct user report — the "why these are recommended" info text was
  // stale the moment Preferences (UXUI pack §15) started actually biasing
  // this row toward the customer's own saved interest, not just the
  // generic rating/distance chain — same mismatch useDiscoverRecommendedPreview
  // itself guards against (store.category, an explicit active chip,
  // overrides the background preference). Mirrors that exact condition so
  // the tooltip never claims personalization that isn't actually applied
  // right now (e.g. while a category chip is active).
  const { data: preferencesForInfo } = usePreferencesQuery();
  const activePreferredCategory = !store.categories.length && preferencesForInfo?.category_slugs?.length ? preferencesForInfo.category_slugs[0] : null;

  // Pagination + "Load more" accumulation, held as ONE state object and
  // adjusted directly during render (React's own documented alternative to
  // an effect that only calls setState — see
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes)
  // rather than two `useEffect`s that each just synchronously call
  // setState, which cascades an extra render and trips
  // react-hooks/set-state-in-effect. `paramsKey` changing resets to page 1
  // with an empty accumulator (a fresh query); `items` changing (new page
  // of real data arrived) merges it in — replacing on page 1, appending
  // otherwise — preserving TASK 21's stable id-ASC pagination by only ever
  // accumulating forward, never replacing an earlier page.
  const paramsKey = JSON.stringify({
    tab: store.tab, search: store.search, categories: store.categories, occasions: store.occasions, subcategories: store.subcategories, giftType: store.giftType,
    excludedSubcategories: store.excludedSubcategories, usageOptions: store.usageOptions,
    priceMin: store.priceMin, priceMax: store.priceMax, sort: store.sort, radiusKm: store.radiusKm,
    ref: store.referencePoint ? `${store.referencePoint.lat},${store.referencePoint.lng}` : null,
  });
  const [pageState, setPageState] = useState({ paramsKey, page: 1, accumulated: [], lastItems: null });

  if (pageState.paramsKey !== paramsKey) {
    setPageState({ paramsKey, page: 1, accumulated: [], lastItems: null });
  }

  const page = pageState.page;
  const giftsQuery = useDiscoverGifts(page, 20);
  const placesQuery = useDiscoverPlaces(page, 20);
  const activeQuery = isGifts ? giftsQuery : placesQuery;
  const items = isGifts ? activeQuery.data?.gifts : activeQuery.data?.places;
  const total = activeQuery.data?.total ?? 0;

  if (pageState.paramsKey === paramsKey && items && items !== pageState.lastItems) {
    setPageState((prev) => ({
      ...prev,
      accumulated: prev.page === 1 ? items : [...prev.accumulated, ...items],
      lastItems: items,
    }));
  }

  const accumulated = pageState.accumulated;
  const hasMore = accumulated.length < total;
  // Review-doc item 6 ("LG Card") — direct user request: guests have no
  // Profile menu to find this in, so it's seeded into the grid itself, at
  // a fixed position (5th tile), Gifts tab only. Purely a render-time
  // splice into a derived array — `accumulated` itself (the real paginated
  // result set "Load more" appends to) is never mutated, so this can't
  // duplicate itself or throw off pagination math (`hasMore`/`total` above
  // are both computed from the real `accumulated` first).
  const PROMO_POSITION = 4;
  const displayItems = LG_CARD_ENABLED && !kids && isGifts && accumulated.length > 0
    ? [...accumulated.slice(0, PROMO_POSITION), LG_CARD_PROMO_SENTINEL, ...accumulated.slice(PROMO_POSITION)]
    : accumulated;
  const isInitialLoading = activeQuery.isLoading && page === 1;
  // A real, found gap (TASK 32R audit) — a failed initial fetch (this
  // exact scenario has happened live before, see docs/KNOWN_ISSUES.md #17)
  // used to fall straight through to `isEmpty`'s generic "No Gifts found"
  // copy, telling a real user there's simply nothing to discover instead
  // of that something went wrong. Only gates the FIRST page — a failed
  // "Load more" leaves the already-loaded results on screen rather than
  // replacing them with an error (the button's own disabled/"Loading…"
  // state already covers that in-flight case; a rejected page-2 fetch
  // just leaves "Load more" tappable again for a retry).
  const isInitialError = activeQuery.isError && page === 1;
  const isEmpty = !isInitialLoading && !isInitialError && accumulated.length === 0;

  // Search-led layout (UXUI pack mocks 2/3): once a term is entered — or on
  // the dedicated /discover/search route — the search field leads and the
  // "Discover" title + category tiles step aside; the default landing (mock
  // 1) is title → tabs → search → category tiles.
  const searchLed = autoFocusSearch || Boolean(store.search);

  const searchField = autoFocusSearch ? (
    <div className="relative px-4">
      <Search className="absolute left-8 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        autoFocus
        value={searchInput}
        onChange={(e) => handleSearchInputChange(e.target.value)}
        placeholder={kids ? t('kids.discover.search', 'Search for gifts or places') : t('discover.search_placeholder', 'Search gifts or places')}
        className="h-12 w-full rounded-xl bg-muted pl-11 pr-11 text-sm outline-none ring-1 ring-black/5 focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={kids ? t('kids.discover.search', 'Search for gifts or places') : t('discover.search_placeholder', 'Search gifts or places')}
      />
      {searchInput && (
        <button type="button" onClick={clearSearchInput} aria-label={t('discover.clear_search', 'Clear search')} className="absolute right-8 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full bg-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <X className="size-3 text-white" aria-hidden="true" />
        </button>
      )}
    </div>
  ) : (
    // Tapping it (from /discover or /discover/places) navigates to the
    // dedicated Search route (customerRoutes.js's own decision); already on
    // /discover/search, it's the real input above.
    <div className="px-4">
      <Link
        href={href('/discover/search')}
        className="flex h-12 items-center gap-2.5 rounded-xl bg-muted px-4 text-sm text-neutral-600 ring-1 ring-black/5 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">{kids ? t('kids.discover.search', 'Search for gifts or places') : t('discover.search_placeholder', 'Search gifts or places')}</span>
      </Link>
    </div>
  );

  const tabs = <DiscoverTabs active={isGifts ? 'gifts' : 'places'} />;

  const pillBase = 'flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  // "Binnen 10 km" (brief 1 Dec 2026, #7): the chosen distance; without one, the chosen place / region as before.
  const distanceLabel = store.referencePoint && store.radiusKm != null
    ? t('od.within_km', 'Within {km} km').replace('{km}', store.radiusKm)
    : selectionDisplayLabel(store.referencePoint, t) ?? t('discover.set_location', 'Set location');

  return (
    // The BottomNav is `fixed` (components/customer/BottomNav.jsx), so it
    // overlays page content rather than pushing it up — this page's own
    // bottom padding is what has to clear it (a direct user bug fix,
    // 2026-09-15, found the last grid row sat underneath it). `pb-24`
    // matches the same clearance FavoritesListScreen.jsx uses.
    // Brief 1 Dec 2026 (#7): compact, results as early as possible: no banner, no visible page title (the bottom nav already says
    // Ontdek; the h1 stays for screen readers), tighter gaps.
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 pt-1 pb-24 lg:px-4 lg:pt-4" data-testid="discover-page">
      <h1 className="sr-only">{t('od.title', 'Discover')}</h1>
      {searchLed ? (
        <>
          {searchField}
          {tabs}
        </>
      ) : (
        <>
          {tabs}
          {/* Theme circles (client brief 04, 30 Nov 2026): curated photo posts per region; hidden when the region has none. Stays above the tiles. */}
          <ThemeCircles />
        </>
      )}

      {/* Phone: search → tiles → control row stacked. Desktop: search and the
          distance/Filters/Sort pills share one row, tiles sit below as a
          compact strip — a wide screen shouldn't get a phone column. */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-6">
        {!searchLed && <div className="lg:col-start-1 lg:row-start-1">{searchField}</div>}

      {/* Category tiles: all four in one row on every width, multi-select. Names / ids from the live admin-managed taxonomy. Hidden while
          searching. */}
      {!searchLed && (
        <div className="grid grid-cols-4 gap-2 px-4 lg:col-span-2 lg:row-start-2 lg:gap-4" data-testid="discover-cat-row">
          {categoriesLoading &&
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-15 animate-pulse rounded-2xl bg-muted" />
            ))}
          {browsableCategories.map((category) => {
            const value = category.giftCategory;
            const Icon = QUICK_CATEGORY_ICONS[value];
            const active = store.categories.includes(value);
            return (
              <motion.button
                key={category.id}
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => store.toggleCategory(value, subIdsOf(value))}
                aria-pressed={active}
                data-testid={`discover-cat-${value}`}
                data-category={value}
                style={catStyle(value)}
                className={`flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-1.5 text-center text-[11px] font-semibold leading-tight text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:h-16 lg:min-h-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-5 lg:text-left lg:text-sm ${
                  active ? SEL_BG : 'border-border bg-background hover:bg-muted/60'
                }`}
              >
                {Icon && <Icon className="size-5 shrink-0 text-[color:var(--cat)]" aria-hidden="true" data-testid="discover-cat-icon" />}
                <span className="min-w-0 break-words">
                  {category.name}
                  {active && <Check className="ml-0.5 inline size-3 align-[-1px] text-[color:var(--cat)]" strokeWidth={3} aria-hidden="true" data-testid="discover-cat-check" />}
                </span>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* "Binnen 10 km" / Filters / Sorteren in one compact row (so Sort's dropdown can open below it). Distance opens the shared location
          selector. */}
      <div className={`flex items-center gap-2 px-4 lg:w-[34rem] ${searchLed ? 'lg:col-span-2 lg:w-auto' : 'lg:col-start-2 lg:row-start-1'}`} data-testid="discover-controls">
        <Link href={href('/discover/location')} className={pillBase} data-testid="discover-distance">
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{distanceLabel}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
        <Link href={href('/discover/filters')} className={pillBase} data-testid="discover-filters">
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('od.filters', 'Filters')}</span>
          {refinementCount > 0 && (
            <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground" aria-label={t('od.filters_active', '{count} active filters').replace('{count}', refinementCount)} data-testid="discover-filters-count">{refinementCount}</span>
          )}
        </Link>
        <div className="relative min-w-0 flex-1">
          <button type="button" onClick={() => setSortOpen((v) => !v)} aria-expanded={sortOpen} data-testid="discover-sort" className={`${pillBase} w-full ${store.sort !== 'recommended' ? 'border-primary text-primary' : ''}`}>
            <ArrowUpDown className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{store.sort !== 'recommended' ? t(`discover.sort.${store.sort}`, SORT_LABELS[store.sort]) : t('od.sort', 'Sort')}</span>
          </button>
          <AnimatePresence>
            {sortOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -4 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="absolute right-0 z-30 mt-2 w-44 origin-top-right overflow-hidden rounded-2xl bg-background p-1 shadow-xl ring-1 ring-black/5"
              >
                {/* 'newest' is Gifts-only (useDiscover.js falls it back to
                    'recommended' server-side for Places) — never offered as
                    a pickable option while on the Places tab. */}
                {Object.entries(SORT_LABELS).filter(([value]) => isGifts || !GIFT_ONLY_SORTS.includes(value)).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => selectSort(value)}
                    className={`block w-full rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted ${store.sort === value ? 'font-semibold text-primary' : 'text-foreground'}`}
                  >
                    {t(`discover.sort.${value}`, label)}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      </div>

      {/* Subcategories: one compact horizontally scrolling row per selected category (never wrapping), in tile order. With several
          categories a small category label sits above each row. "Alles" = the whole category; a chip narrows only its own category. */}
      {subGroups.length > 0 && (
        <div className="flex flex-col gap-1.5" data-testid="discover-sub-rows">
          {subGroups.map((group) => {
            const st = groupState(group.subs.map((x) => x.id), store.subcategories, store.excludedSubcategories);
            const chipCls = (on) => `flex h-7 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors ${on ? `${SEL_BG} ${SEL_LABEL} font-semibold` : 'border-border bg-background text-foreground hover:bg-muted/60'}`;
            const check = <Check className="size-3" strokeWidth={3} aria-hidden="true" />;
            return (
              <div key={group.giftCategory} style={catStyle(group.giftCategory)} data-testid={`discover-sub-row-${group.giftCategory}`}>
                {subGroups.length > 1 && (
                  <p className="px-4 pb-0.5 text-[11px] font-semibold leading-4 text-muted-foreground" data-testid="discover-sub-label">{group.name}</p>
                )}
                <div className={SCROLL_RAIL} role="group" aria-label={t('od.subcats_of', 'Subcategories of {category}').replace('{category}', group.name)}>
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => pickAll(group)}
                    aria-pressed={st.mode === 'all'}
                    data-testid={`discover-sub-all-${group.giftCategory}`}
                    data-parent={group.giftCategory}
                    className={chipCls(st.mode === 'all')}
                  >
                    {t('od.all', 'All')}{st.mode === 'all' && check}
                  </motion.button>
                  {group.subs.map((sub) => {
                    const active = st.mode !== 'all' && st.checked.has(sub.id);
                    return (
                      <motion.button
                        key={sub.id}
                        whileTap={{ scale: 0.94 }}
                        type="button"
                        onClick={() => pickChip(group, sub.id)}
                        aria-pressed={active}
                        data-testid={`discover-sub-${sub.id}`}
                        data-parent={group.giftCategory}
                        className={chipCls(active)}
                      >
                        {sub.name}{active && check}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {showCuratedBrowse ? (
        // Discover §2's no-search curated browse state (mock screen 001) —
        // "Recommended for you" + "New Gifts in [city]", in place of the
        // flat "N results" grid below. Category/subcategory/giftType/price
        // filters still apply to both rows (buildDiscoverParams), only
        // `sort`/pagination are overridden per-row.
        curatedEmpty ? (
          <NoGiftsNearby city={cityLabel} km={searchRadiusKm} t={t} />
        ) : (
        <>
          {/* "Alles bekijken (N)": N = the main list's total, the same params as the filter panel's "Toon N cadeaus", so both match. */}
          <CuratedGiftRow
            title={kids ? t('kids.discover.heading', 'Fun things to discover') : t('discover.recommended_for_you', 'Recommended for you')}
            gifts={recommendedPreview.data?.gifts}
            isLoading={recommendedPreview.isLoading}
            onSeeAll={() => { setSort('recommended'); setBrowseAllGifts(true); }}
            t={t}
            testId="discover-recommended"
            total={activeQuery.data ? total : null}
            infoLabel={t('discover.recommended_info_label', 'Why these are recommended')}
            infoText={
              kids ? null : activePreferredCategory
                ? t(
                    'discover.recommended_info_text_with_preference',
                    'Includes your saved interest ({category}, from Preferences), then ranked by rating, number of reviews, how often it’s been bought, and distance from you.',
                  ).replace('{category}', browsableCategories?.find((c) => c.giftCategory === activePreferredCategory)?.name ?? activePreferredCategory)
                : t(
                    'discover.recommended_info_text',
                    "Based on rating, number of reviews, how often it's been bought, and distance from you.",
                  )
            }
          />
          {/* Haarlem pilot: customer-initiated choice help (Q01 -> Give), closed until opened, outside the question caps. */}
          {!kids && <div className="px-4"><ChoiceHelpEntry placement="discover" /></div>}
          <CuratedGiftRow
            title={kids ? t('kids.filter.new', 'New') : cityLabel ? t('discover.new_gifts_in', 'New Gifts in {city}').replace('{city}', cityLabel) : t('discover.new_gifts', 'New Gifts')}
            gifts={newestPreview.data?.gifts}
            isLoading={newestPreview.isLoading}
            onSeeAll={() => { setSort('newest'); setBrowseAllGifts(true); }}
            t={t}
            testId="discover-newest"
          />
        </>
        )
      ) : (
        <>
          {/* Result count (mock: "24 resultaten") — Sort now lives in the filter row above. */}
          <div className="px-4">
            {isInitialLoading ? (
              <Skeleton className="h-4 w-24 rounded-full" />
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="discover-results-count">
                {t('discover.results_count', '{count} results').replace('{count}', total)}
              </p>
            )}
          </div>

          {isInitialLoading && <GridSkeleton />}

          {isInitialError && (
            <ErrorState
              title={`Could not load ${noun.toLowerCase()}`}
              message="Please check your connection and try again."
              onRetry={() => activeQuery.refetch()}
            />
          )}

          {isEmpty && (
            <NoGiftsNearby city={cityLabel} km={searchRadiusKm} t={t} noun={noun} onClear={reset} />
          )}

          {!isInitialLoading && !isInitialError && !isEmpty && (
            <>
              {/* Direct user request — smooth entrance whenever the result set
                  changes (a filter tweak resets `accumulated` to a fresh page 1,
                  so every card here is "new" to AnimatePresence and gets the
                  same entrance treatment; "Load more" appends without touching
                  already-mounted cards, so only the newly appended ones
                  animate in). `layout` lets already-visible cards reflow
                  smoothly rather than jump when the grid's item count changes;
                  `popLayout` keeps that reflow from waiting on an exiting
                  card's own exit animation to finish first. */}
              <div className={`${GRID_COLS} px-4`}>
                <AnimatePresence mode="popLayout">
                  {displayItems.map((item, i) => (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{ duration: 0.25, ease: 'easeOut', delay: Math.min(i, 10) * 0.02 }}
                    >
                      {item === LG_CARD_PROMO_SENTINEL ? <LgCardPromoTile /> : isGifts ? <GiftCard gift={item} /> : <PlaceCard place={item} />}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {hasMore && (
                <div className="px-4">
                  <Button variant="outline" className="w-full rounded-full" disabled={activeQuery.isFetching} onClick={() => setPageState((prev) => ({ ...prev, page: prev.page + 1 }))}>
                    {activeQuery.isFetching ? 'Loading…' : 'Load more'}
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
