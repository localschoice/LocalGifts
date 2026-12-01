'use client';

/**
 * favorites.gifts / favorites.places (spec §3, screens 028/029; mocks
 * 028_19A_Favorites_Gifts.png / 029_19B_Favorites_Places.png) + empty state
 * (mock 040_K04_No_Favorites.png) — TASK 29, Parts A & B.
 *
 * ONE shared component for both tabs (`type: 'gift' | 'location'`).
 * Reuses existing `GiftCard`/`PlaceCard` from src/components/discover/ —
 * same components Discover itself uses, not a second pair. Reuses
 * `FavoriteHeart` on each card (filled, since everything on this screen is
 * already favorited) — same component, same hook, no special-casing.
 *
 * Un-favoriting from this screen removes the card entirely (not just the
 * heart icon) because `useFavoriteToggle` now also optimistically filters
 * the `['favorites', type]` query cache — see useFavorites.js's own
 * extended comment on the "different query" list-sync problem and why
 * invalidating both caches is the right fix.
 *
 * This whole screen requires a real signed-in session — confirmed by
 * routes/likes.js's own `router.use(requireCustomerAuth)`. Wrapped in
 * RequireCustomerSession, same pattern as My Gifts/Given/Profile.
 * A guest visiting this tab sees the sign-in prompt; their local-only
 * guest favorites are never shown here (they only get *pushed* to the
 * server on sign-in, per Part C — no guest-viewable favorites list,
 * matching spec §5's "local-only **until** account creation/sign-in").
 */
import { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { Heart, Pencil } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { GiftCard } from '@/components/discover/GiftCard';
import { PlaceCard } from '@/components/discover/PlaceCard';
import { useFavoritesQuery } from '@/hooks/useFavorites';
import { useFavoriteSheetStore } from '@/stores/favoriteSheetStore';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { FavoritesListSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';

export function FavoritesListScreen({ type }) {
  const { t } = useLocalization();
  const { data, isLoading, isError } = useFavoritesQuery(type);
  const allItems = data?.items ?? [];
  const isGifts = type === 'gift';
  const [personFilter, setPersonFilter] = useState('');
  const [occasionFilter, setOccasionFilter] = useState('');
  const { data: taxonomy } = useGiveTaxonomy();
  const { locale } = useLocalization();

  // Review #10 - person / occasion chips are generated from what the customer saved.
  const people = isGifts ? [...new Set(allItems.map((i) => i.person_name).filter(Boolean))] : [];
  const occasionKeys = isGifts ? [...new Set(allItems.map((i) => i.occasion_key).filter(Boolean))] : [];
  const occasionLabel = (key) => {
    const o = (taxonomy?.occasions ?? []).find((x) => x.system_key === key);
    return t(`give.taxonomy.occasion.${key}`, o ? (locale === 'nl' ? o.label_nl || o.label_en : o.label_en) : key);
  };
  const items = allItems.filter(
    (i) => (!personFilter || i.person_name === personFilter) && (!occasionFilter || i.occasion_key === occasionFilter)
  );
  const chipCls = (active) =>
    `shrink-0 rounded-full border px-3 py-1 text-sm ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-foreground'}`;

  return (
    <div className="mx-auto w-full max-w-5xl p-4 pb-24">
      <FavoritesHeader active={isGifts ? 'gifts' : 'places'} />

      {/* Loading skeleton */}
      {isLoading && <FavoritesListSkeleton />}

      {/* Error */}
      {isError && (
        <ErrorState title={t('favorites.error', 'Could not load Favorites')} />
      )}

      {/* Review #10 - person / occasion filter chips */}
      {!isLoading && !isError && (people.length > 0 || occasionKeys.length > 0) && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }} className="mt-3 flex gap-2 overflow-x-auto pb-1" data-testid="fav-chips">
          <motion.button whileTap={{ scale: 0.92 }} type="button" className={chipCls(!personFilter && !occasionFilter)} onClick={() => { setPersonFilter(''); setOccasionFilter(''); }}>
            {t('favorites.chips.all', 'All')} ({allItems.length})
          </motion.button>
          {people.map((name) => (
            <motion.button whileTap={{ scale: 0.92 }} key={`p:${name}`} type="button" className={chipCls(personFilter === name)} onClick={() => setPersonFilter(personFilter === name ? '' : name)}>
              {name} ({allItems.filter((i) => i.person_name === name).length})
            </motion.button>
          ))}
          {occasionKeys.map((key) => (
            <motion.button whileTap={{ scale: 0.92 }} key={`o:${key}`} type="button" className={chipCls(occasionFilter === key)} onClick={() => setOccasionFilter(occasionFilter === key ? '' : key)}>
              {occasionLabel(key)} ({allItems.filter((i) => i.occasion_key === key).length})
            </motion.button>
          ))}
        </motion.div>
      )}

      {/* Empty state — per tab (§12: "empty states are per tab"), per mock 040 */}
      {!isLoading && !isError && allItems.length === 0 && (
        <EmptyFavorites type={type} t={t} />
      )}

      {/* Grid of cards — same GiftCard/PlaceCard Discover uses, not new components */}
      {!isLoading && !isError && items.length > 0 && (
        <>
          {/* V3 (1 Dec 2026): "2 opgeslagen Gifts" + the sort (newest first, the order the list already has) */}
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground" data-testid="fav-count-row">
            <p data-testid="fav-count">
              {isGifts
                ? (items.length === 1 ? t('wl.fav.count_gifts_one', '1 saved Gift') : t('wl.fav.count_gifts', '{n} saved Gifts').replace('{n}', String(items.length)))
                : (items.length === 1 ? t('wl.fav.count_places_one', '1 saved Place') : t('wl.fav.count_places', '{n} saved Places').replace('{n}', String(items.length)))}
            </p>
            <p className="shrink-0 text-xs" data-testid="fav-sort"><span className="sr-only">{t('wl.fav.sort_by', 'Sort by')}: </span>{t('wl.fav.newest', 'Newest first')}</p>
          </div>
          <motion.div layout className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <AnimatePresence mode="popLayout">
            {items.map((item, index) => {
              if (isGifts) {
                // item.gift is the same card-shape as GET /api/lg/gifts
                // (likes.service.js:fetchGiftsById uses the same GIFT_CARD_FIELDS)
                return <SavedGiftTile key={item.entity_id} index={index} item={item} occasionLabel={occasionLabel} t={t} />;
              }
              // item.location is the same shape as GET /api/lg/places
              return (
                <motion.div key={item.entity_id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.3, delay: Math.min(index, 8) * 0.05 }}>
                  <PlaceCard place={item.location} />
                </motion.div>
              );
            })}
            </AnimatePresence>
          </motion.div>
        </>
      )}
    </div>
  );
}

/**
 * Likes & Wishlist V3 (1 Dec 2026): the Favorites title + three tabs (Gifts / Plekken / Wishlist), shared by the three routes.
 */
export function FavoritesHeader({ active }) {
  const { t } = useLocalization();
  const tab = (key, href, label) => (
    <Link
      href={href}
      aria-current={active === key ? 'page' : undefined}
      data-testid={`fav-tab-${key}`}
      className={`flex min-h-11 flex-1 items-center justify-center border-b-2 py-2.5 text-center ${active === key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}
    >
      {label}
    </Link>
  );
  return (
    <>
      <motion.h1 initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="text-xl font-bold">{t('wl.fav.title', 'Favorites')}</motion.h1>
      <nav aria-label={t('wl.fav.title', 'Favorites')} className="mt-3 flex border-b text-sm font-medium">
        {tab('gifts', '/favorites', t('wl.tab.gifts', 'Gifts'))}
        {tab('places', '/favorites/places', t('wl.tab.places', 'Places'))}
        {tab('wishlist', '/favorites/wishlist', t('wl.tab.wishlist', 'Wishlist'))}
      </nav>
    </>
  );
}

/**
 * Per-tab empty state — matches mock 040 (heart icon, tab-specific copy,
 * CTA back into Discover). Each tab has its own message per §12.
 */
function EmptyFavorites({ type, t }) {
  const isGifts = type === 'gift';

  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-accent">
        <Heart className="size-8 text-primary" aria-hidden="true" />
      </div>
      <div>
        <h2 className="text-base font-semibold">
          {isGifts ? t('favorites.empty.gifts_title', 'No saved Gifts yet') : t('favorites.empty.places_title', 'No saved Places yet')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isGifts
            ? t('favorites.empty.gifts_subtitle', 'Tap the heart on a Gift to find it here.')
            : t('favorites.empty.places_subtitle', 'Tap the heart on a Place to find it here.')}
        </p>
      </div>
      <Button className="w-full max-w-xs" render={<Link href="/discover" />} nativeButton={false}>
        {t('favorites.empty.cta', 'Discover')} {isGifts ? t('favorites.tabs.gifts', 'Gifts') : t('favorites.tabs.places', 'Places')}
      </Button>
    </div>
  );
}

/**
 * Review #10 - one saved Gift: the card, its person / occasion label with an
 * edit link, and - when the Gift can no longer be bought - a clear label, a
 * Remove button and up to three similar Gifts. Nothing here is a purchase: a
 * Gift someone already bought is never listed here, it stays in My Gifts.
 */
function SavedGiftTile({ item, occasionLabel, t, index = 0 }) {
  const reduce = useReducedMotion();
  const gift = item.gift;
  const unavailable = gift.availability_state && gift.availability_state !== 'live';
  const [similarOpen, setSimilarOpen] = useState(false);
  const hasSimilar = item.similar_gifts?.length > 0;
  const openSheet = useFavoriteSheetStore((s) => s.open);
  const reasonText = {
    not_redeemable: t('favorites.unavailable.not_redeemable', 'Not available any more'),
    stopped_by_admin: t('favorites.unavailable.stopped', 'Not for sale right now'),
    business_closed: t('favorites.unavailable.closed', 'This business is not selling right now'),
    sold_out: t('favorites.unavailable.sold_out', 'Sold out'),
    expired: t('favorites.unavailable.expired', 'No longer offered'),
    draft: t('favorites.unavailable.stopped', 'Not for sale right now'),
    not_published: t('favorites.unavailable.stopped', 'Not for sale right now'),
  }[gift.unavailability_reason] ?? t('favorites.unavailable.stopped', 'Not for sale right now');
  const hasLink = item.person_name || item.occasion_key;

  return (
    <motion.div
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.3, delay: Math.min(index, 8) * 0.05 }}
      className={unavailable ? 'col-span-2 sm:col-span-3 lg:col-span-4' : ''}
      data-testid={unavailable ? 'fav-unavailable' : 'fav-item'}
    >
      <div className={unavailable ? 'w-[calc(50%-6px)] sm:w-[calc(33.333%-8px)] lg:w-[calc(25%-9px)]' : ''}>
        <div className={unavailable ? 'opacity-70' : ''}>
          <GiftCard gift={gift} />
        </div>
        {unavailable && (
          <span className="mt-2 inline-flex rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">{reasonText}</span>
        )}
        {unavailable && hasSimilar && (
          <Button size="sm" className="mt-2 w-full rounded-full" data-testid="fav-see-similar" onClick={() => setSimilarOpen(true)}>
            {t('favorites.viewSimilar', 'View similar Gifts')} →
          </Button>
        )}
      </div>
      {/* V3 (1 Dec 2026): one compact "Voor wie?" action per card (the long "add person or occasion" text overlapped at 2 columns) */}
      <div className="mt-1 flex min-w-0 items-center justify-end gap-1 text-xs text-muted-foreground" data-testid="fav-link-row">
        {hasLink && (
          <span className="min-w-0 flex-1 truncate" data-testid="fav-link-label">
            {[item.person_name, item.occasion_key ? occasionLabel(item.occasion_key) : null].filter(Boolean).join(' - ')}
          </span>
        )}
        <button
          type="button"
          aria-label={hasLink ? t('favorites.editLink', 'Change who or what this is for') : t('wl.fav.add_link', 'Add a person or occasion')}
          className="flex min-h-11 shrink-0 items-center gap-1 rounded-full px-1 font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => openSheet({ type: 'gift', id: item.entity_id, mode: 'edit', person_name: item.person_name, occasion_key: item.occasion_key })}
          data-testid="fav-who"
        >
          <Pencil className="size-3" aria-hidden="true" />
          {!hasLink && <span className="whitespace-nowrap">{t('wl.fav.who', 'Who is it for?')}</span>}
        </button>
      </div>
      {unavailable && hasSimilar && (
        <Sheet open={similarOpen} onOpenChange={setSimilarOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle className="text-lg font-semibold">{item.person_name ? t('favorites.similarFor', 'Similar Gifts for {name}').replace('{name}', item.person_name) : t('favorites.similar', 'Alternatives you can still give')}</SheetTitle>
            </SheetHeader>
            <SheetBody className="px-5 pb-6" data-testid="fav-similar">
              <div className="grid grid-cols-2 gap-3">
                {item.similar_gifts.map((g) => (
                  <GiftCard key={g.id} gift={g} />
                ))}
              </div>
            </SheetBody>
          </SheetContent>
        </Sheet>
      )}
    </motion.div>
  );
}
