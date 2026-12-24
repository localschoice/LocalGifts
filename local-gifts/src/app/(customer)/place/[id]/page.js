'use client';

/**
 * place.detail - Store Page (client review 2023-10-26, "Store Pages - UX &
 * UI upgrade"). One shared header on every tab (back / logo / save / share,
 * swipeable photo gallery with a "1/N" counter, name, description, quick-info
 * chips) above FOUR tabs: Overview / Gifts / Reviews / Menu & Prices. The
 * active tab lives in `?tab=` so a tab can be shared/bookmarked and the
 * browser back button behaves; the old `/place/[id]/menu` route redirects to
 * `?tab=menu`. Business content is managed in the existing Business
 * Dashboard - nothing here is editable.
 *
 * Same brand theme throughout (red/white/navy design tokens). Disclosed
 * gaps vs. the mock (no real data exists): no video/mission/team members,
 * no reservation flag, no per-review photos or Food/Service/Atmosphere
 * review categories. "Write a review" (27 Nov 2026) leads to the review form
 * of a Gift the visitor used at this business.
 */
import { useState, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useParams, useSearchParams, usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import { Star, Share2, Heart, ChevronLeft, ChevronRight, MapPin, ExternalLink } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useFavoriteToggle } from '@/hooks/useFavorites';
import { useLocalization } from '@/providers/LocalizationProvider';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { PlaceTabs } from '@/components/place/PlaceTabs';
import { PlaceOverviewTab } from '@/components/place/PlaceOverviewTab';
import { PlaceGiftsTab } from '@/components/place/PlaceGiftsTab';
import { PlaceMenuTab } from '@/components/place/PlaceMenuTab';
import { PlaceGallery } from '@/components/place/PlaceGallery';
import { PlaceGalleryDialog } from '@/components/place/PlaceGalleryDialog';
import { PlaceInfoChips } from '@/components/place/PlaceInfoChips';
import { PLACE_TAB_VALUES } from '@/components/place/placeConstants';
import { PlaceReviewsTab } from '@/components/place/PlaceReviewsTab';
import { directionsHref } from '@/components/place/GooglePlaceMap';
import { PlaceGiftCarousel } from '@/components/place/PlaceGiftCarousel';
import { withGoogleHours } from '@/lib/googleHours';
import { useWorld } from '@/hooks/useWorld';
import { KidsNotFound } from '@/components/kids/KidsNotFound';
import { useChildMode } from '@/hooks/useChildMode';
import { ChildPlaceSave } from '@/components/kids/child/ChildPlaceSave';

// LocalGifts for Kids (brief P07): the server sends a Kids projection of the store (its Kids-approved Gifts and factual basics, no menu,
// reviews, contact or links; 404 when it has no Kids Gift). The Kids page opens on its Gifts, shows Gifts / Over only, no share, and
// no external route link (map stays, address shown without the copy / directions buttons).
const KIDS_TABS = [
  { value: 'gifts', labelKey: 'kids.store.gifts', label: 'Gifts', icon: 'Gift' },
  { value: 'overview', labelKey: 'kids.store.about', label: 'About', icon: 'Home' },
];

function usePlaceDetail(id) {
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const { locale } = useLocalization();
  return useQuery({
    // lang: Google reviews come back in the visitor's language
    queryKey: ['place-detail', id, referencePoint?.lat, referencePoint?.lng, locale],
    queryFn: () => lgCustomerApi.placeDetail(id, { lat: referencePoint?.lat, lng: referencePoint?.lng, lang: locale === 'en' ? 'en' : 'nl' }).then((res) => res.data),
    enabled: !!id,
  });
}

export default function PlaceDetailPage() {
  // TASK 25 fix: see gift/[id]/page.js's own comment — `params` is a
  // Promise in this Next.js version; `useParams()` is the correct client
  // component hook, not destructuring the prop.
  const { id } = useParams();
  const router = useRouter();
  const { t, locale } = useLocalization();
  const { kids, href } = useWorld();
  // Kids phase 2 (P07): in child mode the heart saves the place for the child (child/ChildPlaceSave.jsx)
  const { active: childMode } = useChildMode();
  const { data: place, isLoading, isError, error } = usePlaceDetail(id);
  const { isFavorited, toggle } = useFavoriteToggle('location', id);
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const tabParam = searchParams.get('tab');
  const defaultTab = kids ? 'gifts' : 'overview';
  const tabValues = kids ? KIDS_TABS.map((x) => x.value) : PLACE_TAB_VALUES;
  const activeTab = tabValues.includes(tabParam) ? tabParam : defaultTab;
  function setActiveTab(tab) {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === defaultTab) params.delete('tab'); else params.set('tab', tab);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }
  // ONE MASTER 13 Nov §08: the four information panels start closed; several may be open; tiles 1/2/4 open (and scroll to) theirs.
  const [openPanels, setOpenPanels] = useState(() => new Set());
  function togglePanel(panel) {
    setOpenPanels((prev) => { const next = new Set(prev); if (next.has(panel)) next.delete(panel); else next.add(panel); return next; });
  }
  function openPanel(panel) {
    setActiveTab('overview');
    setOpenPanels((prev) => new Set(prev).add(panel));
    setTimeout(() => document.getElementById(`place-panel-${panel}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }
  // Direct user request (2026-09-15) — a star-rating filter, now driving
  // the Reviews tab directly (the earlier "See all" Sheet modal is gone;
  // the dedicated tab replaces it). `null` = all ratings.
  const [reviewsRatingFilter, setReviewsRatingFilter] = useState(null);
  // Review-doc item 1 — mock screen 01's "All / Value / Offer" chips.
  const [giftFilter, setGiftFilter] = useState('all');
  // A4: the element that opened the gallery, so closing it returns focus there.
  const [galleryOpener, setGalleryOpener] = useState(null);
  // Client 27 Nov 2026 item 4: Google's opening hours when the API has them, else the hours saved in LocalGifts.
  const hoursPlace = useMemo(() => withGoogleHours(place), [place]);

  if (isLoading) {
    return (
      <div className="bg-background pb-12">
        <Skeleton className="h-48 w-full rounded-none sm:h-64" />
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          <Skeleton className="h-6 w-2/3 max-w-xs" />
          <Skeleton className="mt-2 h-4 w-1/3 max-w-[150px]" />
          <div className="mt-8 space-y-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    );
  }

  if (kids && (error?.response?.status === 404 || (!isError && !place))) return <KidsNotFound discoverPath="/discover/places" testId="kids-place-not-found" />;
  if (isError || !place) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center">
        <ErrorState title={t('place.not_found.title', 'Place not found')} message={t('place.not_found.message', 'It may no longer be active.')} />
        <Link href={href('/discover/places')} className="mt-4 text-sm text-primary underline">{t('place.not_found.back', 'Back to Discover')}</Link>
      </div>
    );
  }

  // Kids: no review data at all (the projection has none; also never shown from cache)
  const rating = !kids && place.rating_average != null ? place.rating_average.toFixed(1) : null;
  // Highest overall_rating first, most recent submitted_at as the tiebreak
  // — a stable, meaningful default order for the Reviews tab's list.
  const sortedReviews = [...(place.reviews ?? [])].sort((a, b) =>
    (b.overall_rating ?? 0) - (a.overall_rating ?? 0) ||
    new Date(b.submitted_at ?? 0) - new Date(a.submitted_at ?? 0)
  );
  // Star counts computed once from the FULL list (not the filtered view) so
  // the filter pills'/bar chart's own counts stay stable regardless of
  // which one is currently selected.
  const reviewCountsByStar = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of sortedReviews) {
    if (r.overall_rating != null && reviewCountsByStar[r.overall_rating] != null) {
      reviewCountsByStar[r.overall_rating] += 1;
    }
  }
  const filteredReviews = reviewsRatingFilter == null
    ? sortedReviews
    : sortedReviews.filter((r) => r.overall_rating === reviewsRatingFilter);
  const filteredGifts = giftFilter === 'all' ? place.gifts : (place.gifts ?? []).filter((g) => g.type === giftFilter);
  const mapLat = place.coordinates?.lat ?? place.coordinates?.[1];
  const mapLng = place.coordinates?.lng ?? place.coordinates?.[0];
  // Google Maps directions to the business (its linked Google listing when Admin linked one).
  const mapsHref = directionsHref({ lat: mapLat, lng: mapLng, address: place.address, placeId: place.google_place_id });

  const googleRating = !kids && place.google_rating?.rating != null && place.google_rating?.count > 0 ? place.google_rating : null;
  const googleRatingText = googleRating ? googleRating.rating.toLocaleString(locale === 'nl' ? 'nl-NL' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : null;
  const description = (locale === 'nl' ? place.description_nl || place.description_en : place.description_en || place.description_nl) || null;

  const actionBtn = 'flex size-9 items-center justify-center rounded-full text-navy transition-colors hover:bg-muted active:scale-95';
  const share = () => navigator.share?.({ title: place.name, url: window.location.href }).catch(() => {});
  const favoriteLabel = kids
    ? (isFavorited ? t('kids.store.saved', 'One of my favourite places') : t('kids.store.favorite', 'Save this place'))
    : isFavorited ? t('place.header.remove_favorite', 'Remove from favorites') : t('place.header.save_favorite', 'Save to favorites');

  return (
    <div className="bg-background pb-12" data-testid="place-page">
      <div className="lg:mx-auto lg:max-w-6xl lg:px-8 lg:py-6">
        {/* Header bar: back / logo / save + share - identical on every tab. */}
        <div className="flex items-center justify-between px-3 py-2 lg:px-0">
          <button type="button" onClick={() => router.back()} aria-label={t('place.header.back', 'Back')} className={actionBtn}>
            <ChevronLeft className="size-6" aria-hidden="true" />
          </button>
          <Link href={href('/home')} aria-label="LocalGifts, Home" className="inline-flex shrink-0"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={104} height={32} priority className="h-9 w-auto mix-blend-multiply" /></Link>
          <div className="flex items-center gap-1">
            <CustomerLanguageToggle className="mr-1" />
            {kids && childMode ? <ChildPlaceSave place={place} className={actionBtn} /> : (
              <button type="button" onClick={() => toggle().catch(() => {})} aria-pressed={isFavorited} aria-label={favoriteLabel} data-testid="place-favorite" className={`${actionBtn} ${isFavorited ? 'text-primary' : ''}`}>
                <Heart className={`size-5 ${isFavorited ? 'fill-primary' : ''}`} aria-hidden="true" />
              </button>
            )}
            {!kids && (
              <button type="button" onClick={share} aria-label={t('place.header.share', 'Share')} className={actionBtn}>
                <Share2 className="size-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* minmax(0,1fr) + min-w-0: the Gift carousel must scroll inside the column, not widen the page on desktop */}
        <div className="lg:mt-4 lg:grid lg:grid-cols-[420px_minmax(0,1fr)] lg:gap-10">
          {/* Photo gallery (sticky on desktop). */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="relative mx-4 h-40 overflow-hidden rounded-2xl bg-muted sm:h-60 lg:mx-0 lg:h-[480px] lg:rounded-3xl lg:shadow-md"
            >
              <PlaceGallery images={place.images ?? []} name={place.name} onOpenGallery={place.images?.length ? setGalleryOpener : undefined} />
              {/* top-left: the bottom corners hold the photo counter and "Bekijk alle foto's" */}
              {place.city?.name && (
                <span className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy shadow-sm" data-testid="place-city-pill">
                  <MapPin className="size-3.5 text-primary" aria-hidden="true" /> {place.city.name}
                </span>
              )}
            </motion.div>
          </div>

          <div className="min-w-0">
            {/* Name, description and quick-info chips - shared by all tabs. */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: 'easeOut', delay: 0.1 }}
              className="space-y-2 px-4 pt-3 lg:space-y-3 lg:px-0 lg:pt-0"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {/* #3 (24 Nov 2026): the Admin-approved business logo */}
                  {place.logo_url && (
                    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-1 shadow-sm lg:size-14" data-testid="place-logo">
                      {/* eslint-disable-next-line @next/next/no-img-element -- Admin-approved merchant logo from storage */}
                      <img src={place.logo_url} alt={`${place.name} logo`} className="max-h-full max-w-full object-contain" />
                    </span>
                  )}
                  <h1 className="min-w-0 text-[22px] font-extrabold leading-tight text-navy [overflow-wrap:anywhere] lg:text-3xl">{place.name}</h1>
                </div>
                {/* Linked Google listing (Admin): its stars + review count, opening Google Maps. Otherwise the LocalGifts rating. */}
                {googleRating ? (
                  <a
                    href={googleRating.url ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('place.google_rating_aria', '{rating} stars from {count} Google reviews, opens Google Maps').replace('{rating}', googleRatingText).replace('{count}', String(googleRating.count))}
                    className="mt-1 flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-navy"
                    data-testid="place-google-rating"
                  >
                    <Star className="size-4 fill-warning text-warning" aria-hidden="true" />
                    <span className="font-bold text-navy">{googleRatingText}</span> ({googleRating.count.toLocaleString(locale === 'nl' ? 'nl-NL' : 'en-GB')})
                    <span className="font-semibold">· Google</span>
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : rating && (
                  <button type="button" onClick={() => setActiveTab('reviews')} className="mt-1 flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-navy" data-testid="place-rating">
                    <Star className="size-4 fill-warning text-warning" aria-hidden="true" />
                    <span className="font-bold text-navy">{rating}</span> ({place.rating_count})
                    <ChevronRight className="size-4 text-warning" aria-hidden="true" />
                  </button>
                )}
              </div>
              {description && <p className="line-clamp-3 text-[13.5px] leading-snug text-muted-foreground lg:text-[15px] lg:leading-relaxed">{description}</p>}
              <PlaceInfoChips place={hoursPlace} onShowHours={() => openPanel('hours')} onShowLocation={() => openPanel('practical')} onShowFindHere={() => openPanel('find')} />
            </motion.div>

            <div className="mt-3">
              <PlaceTabs active={activeTab} onChange={setActiveTab} tabs={kids ? KIDS_TABS : undefined} />
            </div>

            {/* Gift carousel + banner, always below the tabs when the business has live Gifts (not repeated on the Cadeaus tab). */}
            {activeTab !== 'gifts' && (place.gifts?.length ?? 0) > 0 && (
              <div className="px-4 pt-4 lg:px-0 lg:pt-6"><PlaceGiftCarousel place={place} onSeeAll={() => setActiveTab('gifts')} /></div>
            )}
            <div id="place-tabpanel" role="tabpanel" aria-labelledby={`place-tab-${activeTab}`} className="px-4 py-4 lg:px-0 lg:py-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                >
                  {activeTab === 'overview' && (
                    <PlaceOverviewTab place={hoursPlace} mapLat={mapLat} mapLng={mapLng} mapsHref={mapsHref} openPanels={openPanels} onTogglePanel={togglePanel} readOnly={kids} />
                  )}
                  {activeTab === 'gifts' && (
                    <PlaceGiftsTab place={place} giftFilter={giftFilter} setGiftFilter={setGiftFilter} filteredGifts={filteredGifts} />
                  )}
                  {activeTab === 'reviews' && !kids && (
                    <PlaceReviewsTab
                      place={place}
                      rating={rating}
                      sortedReviews={sortedReviews}
                      reviewCountsByStar={reviewCountsByStar}
                      reviewsRatingFilter={reviewsRatingFilter}
                      setReviewsRatingFilter={setReviewsRatingFilter}
                      filteredReviews={filteredReviews}
                    />
                  )}
                  {activeTab === 'menu' && !kids && <PlaceMenuTab placeId={id} placeName={place.name} />}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
      {galleryOpener && <PlaceGalleryDialog photos={place.gallery ?? []} name={place.name} opener={galleryOpener} onClose={() => setGalleryOpener(null)} />}
    </div>
  );
}
