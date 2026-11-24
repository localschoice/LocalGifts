'use client';

/**
 * Developer Addendum 16 Nov 2026 (point 3): large full-screen photo viewer. Swipe, previous / next buttons and arrow keys when there is more
 * than one photo, an obvious Close (also Esc), body scroll locked while open, focus returns to the photo that opened it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export function PhotoViewer({ photos, startIndex = 0, alt, onClose, labels }) {
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), photos.length - 1));
  const closeRef = useRef(null);
  const touch = useRef(null);
  const many = photos.length > 1;
  const step = useCallback((d) => setIndex((i) => (i + d + photos.length) % photos.length), [photos.length]);

  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && many) step(1);
      else if (e.key === 'ArrowLeft' && many) step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      opener?.focus?.();
    };
  }, [onClose, many, step]);

  const btn = 'flex size-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
  // Rendered into <body>: a transformed / sticky ancestor (the Gift hero) must never trap the full-screen overlay.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[60] flex flex-col bg-black"
      data-testid="photo-viewer"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current == null || !many) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between px-3 pt-[max(12px,env(safe-area-inset-top))]">
        <span className="min-w-11 text-sm font-semibold text-white/90" data-testid="photo-viewer-counter">{many ? `${index + 1}/${photos.length}` : ''}</span>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={labels?.close ?? 'Close'} className={btn} data-testid="photo-viewer-close">
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <Image src={photos[index]} alt={`${alt} ${many ? index + 1 : ''}`.trim()} fill sizes="100vw" className="object-contain" unoptimized data-testid="photo-viewer-image" />
        {many && (
          <>
            <button type="button" onClick={() => step(-1)} aria-label={labels?.prev ?? 'Previous photo'} className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`} data-testid="photo-viewer-prev"><ChevronLeft className="size-6" aria-hidden="true" /></button>
            <button type="button" onClick={() => step(1)} aria-label={labels?.next ?? 'Next photo'} className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`} data-testid="photo-viewer-next"><ChevronRight className="size-6" aria-hidden="true" /></button>
          </>
        )}
      </div>
      <div className="h-[max(16px,env(safe-area-inset-bottom))]" />
    </div>,
    document.body,
  );
}
