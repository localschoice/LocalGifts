'use client';

/**
 * Gift page "Menu & Prijzen" (Gift Page refinement V2, 25 Nov 2026). The Store Page's own public menu photos (GET /api/lg/locations/:id/menu,
 * the same query the Store Page's Menu tab uses, so both read one cache), in ONE swipeable row. The Gift's optional menu reference
 * (gifts.menu_photo_id) goes first with a subtle red outline; the others keep the Store Page order. No reference, or a reference that no longer
 * exists = the original order. Each photo carries the existing short name (its menu category) and opens full size in the shared PhotoViewer.
 * No photos = the caller hides the whole block (useGiftMenuPhotos returns []).
 */
import { useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { PhotoViewer } from '@/components/shared/PhotoViewer';

/** The Store Page photo menu flattened in its existing order, with the Gift's reference first. Pure, exported for reuse. */
export function orderMenuPhotos(photoMenu, referenceId) {
  const flat = (photoMenu?.categories ?? []).flatMap((c) => (c.photos ?? []).map((p) => ({ id: p.id, url: p.url, alt: p.alt ?? '', name: c.name ?? '' })))
    .filter((p) => p.url);
  const index = referenceId ? flat.findIndex((p) => p.id === referenceId) : -1;
  if (index < 0) return flat.map((p) => ({ ...p, selected: false }));
  return [{ ...flat[index], selected: true }, ...flat.filter((_, i) => i !== index).map((p) => ({ ...p, selected: false }))];
}

/** @returns {{ photos: Array<{id,url,alt,name,selected}>, isLoading: boolean }} */
export function useGiftMenuPhotos(locationId, referenceId) {
  const { data, isLoading } = useQuery({
    queryKey: ['place-menu', locationId],
    queryFn: () => lgCustomerApi.locationMenu(locationId).then((r) => r.data),
    enabled: !!locationId,
    retry: false,
  });
  return { photos: orderMenuPhotos(data?.photo_menu, referenceId), isLoading };
}

export function GiftMenuCarousel({ photos, t, viewerLabels }) {
  const [openIndex, setOpenIndex] = useState(null);
  const label = (p) => p.name || t('gp.menu.fallback_name', 'Menu');
  return (
    <>
      <ul
        className="-mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1 pt-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="gift-menu-carousel"
      >
        {photos.map((p, i) => (
          <li key={p.id} className="w-28 shrink-0 snap-start">
            <button
              type="button"
              onClick={() => setOpenIndex(i)}
              aria-label={t('gp.menu.open', 'Open {name} full size').replace('{name}', label(p))}
              className={`block w-full overflow-hidden rounded-xl border bg-card text-left shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${p.selected ? 'border-primary ring-1 ring-primary/60' : 'border-border'}`}
              data-testid="gift-menu-photo"
              data-photo-id={p.id}
              data-selected={p.selected ? 'true' : undefined}
              title={p.selected ? t('gp.menu.selected', 'Selected for this Gift') : undefined}
            >
              <span className="relative block aspect-[4/3] w-full bg-muted">
                <Image src={p.url} alt={p.alt || label(p)} fill sizes="112px" className="object-cover" unoptimized />
              </span>
              <span className="block truncate px-2 py-1.5 text-center text-xs font-bold text-navy" data-testid="gift-menu-photo-name">{label(p)}</span>
            </button>
          </li>
        ))}
      </ul>
      {openIndex != null && (
        <PhotoViewer photos={photos.map((p) => p.url)} startIndex={openIndex} alt={label(photos[openIndex])} onClose={() => setOpenIndex(null)} labels={viewerLabels} />
      )}
    </>
  );
}
