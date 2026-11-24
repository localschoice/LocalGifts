'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { ImageOff, Images } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

// Swipeable photo strip (CSS scroll-snap) with the "1/12" counter from the
// Store Page mockups. A single photo (or none) shows no counter.
// `onOpenGallery` (A4, public Store Page only): the photos open the full gallery. Without it, as in the A3 preview, nothing here changes.
export function PlaceGallery({ images = [], name, onOpenGallery }) {
  const { t } = useLocalization();
  const ref = useRef(null);
  const [index, setIndex] = useState(0);

  function handleScroll() {
    const el = ref.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  if (images.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-muted/50 text-muted-foreground/50">
        <ImageOff className="size-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <>
      <div
        ref={ref}
        onScroll={handleScroll}
        className="flex h-full snap-x snap-mandatory overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((src, i) => (
          <div key={src} className="relative h-full w-full shrink-0 snap-center">
            <Image src={src} alt={`${name} ${i + 1}`} fill priority={i === 0} sizes="(min-width: 1024px) 420px, 100vw" className="object-cover" unoptimized />
            {onOpenGallery && (
              <button type="button" onClick={(event) => onOpenGallery(event.currentTarget)} aria-label={t('A4.gallery.show_all', 'View all photos')} className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" tabIndex={i === 0 ? 0 : -1} />
            )}
          </div>
        ))}
      </div>
      {images.length > 1 && (
        <span className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-semibold text-white" aria-live="polite">
          {index + 1}/{images.length}
        </span>
      )}
      {onOpenGallery && (
        <button type="button" onClick={(event) => onOpenGallery(event.currentTarget)} className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-navy shadow-md transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:text-sm" data-testid="view-all-photos">
          <Images className="size-4" aria-hidden="true" /> {t('A4.gallery.show_all', 'View all photos')}
        </button>
      )}
    </>
  );
}
