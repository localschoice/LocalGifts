'use client';

/**
 * LocalGifts for Kids phase 2 - P09 My places in child mode: the child's saved places (only Kids-eligible stores can be saved). Tap ->
 * the Kids Store page; remove with Undo; a stored place that is no longer available is marked, never shown with its details.
 * Empty -> Kids Discover Places.
 */
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, X, ImageOff } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildPlaces, useChildListToggle } from '@/hooks/useKidsChild';
import { Button } from '@/components/ui/button';
import { ChildPageTitle, ChildEmpty, ChildGridSkeleton, childScreen } from './ChildShared';

function PlaceTile({ item, onRemove, pending }) {
  const { t } = useLocalization();
  const available = item.available !== false && !!item.name;
  const name = available ? item.name : t('kidsc.places.unavailable_title', "This place isn't available right now");
  const body = (
    <>
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-muted">
        {available && item.images?.[0]
          ? <Image src={item.images[0]} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" unoptimized />
          : <span className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-10" aria-hidden="true" /></span>}
      </span>
      <span className="block space-y-0.5 p-3">
        <span className="line-clamp-2 block text-[14px] font-bold leading-tight text-foreground">{name}</span>
        {available && item.city?.name && <span className="block truncate text-xs text-muted-foreground">{item.city.name}</span>}
        {!available && <span className="block text-xs font-semibold text-[var(--primary-text)]" data-testid="kids-place-unavailable">{t('kids.common.unavailable', "This isn't available right now.")}</span>}
      </span>
    </>
  );
  return (
    <li className="relative overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-black/5" data-testid="kids-place-card">
      {available
        ? <Link href={`/kids/place/${encodeURIComponent(item.id)}`} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-place-open">{body}</Link>
        : <div aria-disabled="true" className="opacity-80">{body}</div>}
      <button
        type="button"
        onClick={() => onRemove(item)}
        disabled={pending}
        aria-label={t('kidsc.places.remove', 'Remove {name}').replace('{name}', name)}
        className="absolute right-2 top-2 z-10 flex size-11 items-center justify-center rounded-full bg-background/95 text-foreground shadow-sm ring-1 ring-black/10 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        data-testid="kids-place-remove"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </li>
  );
}

export function ChildPlacesScreen() {
  const { t } = useLocalization();
  const places = useChildPlaces();
  const { run, pendingIds } = useChildListToggle('places');
  const items = places.data ?? [];
  const remove = (item) => run(item.id, false, { item, removedText: t('kids.places.removed', 'Place removed.') });

  return (
    <div className={childScreen} data-testid="kids-places">
      <ChildPageTitle eyebrow={t('kids.for_you.places', 'My places')} title={t('kids.places.title', "Places I'd love to go!")} />
      {places.isLoading && <ChildGridSkeleton />}
      {places.isError && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-muted-foreground">{t('kids.common.error', 'Something went wrong. Let’s try again.')}</p>
          <Button variant="outline" className="rounded-full" onClick={() => places.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
        </div>
      )}
      {places.isSuccess && !items.length && (
        <ChildEmpty icon={MapPin} title={t('kids.places.empty', 'Save the places you like.')} ctaHref="/kids/discover/places" ctaLabel={t('kids.places.discover', 'Discover places')} testId="kids-places-empty" />
      )}
      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="kids-places-grid">
          {items.map((item) => <PlaceTile key={item.id} item={item} onRemove={remove} pending={pendingIds.has(item.id)} />)}
        </ul>
      )}
    </div>
  );
}
