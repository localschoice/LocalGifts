'use client';

/**
 * "Pak zelf een cadeau uit" / "Unwrap a gift yourself" demo. The app has no guest-accessible example Reveal ROUTE (every Reveal route
 * needs a real token), so this plays the recorded example of the complete four-part Gift Reveal (public/reveal/gift-reveal-example.mp4,
 * recorded from our own Reveal by scripts/record-example-video.mjs) fullscreen, the same pattern as the Gift page purchase popup's
 * "Bekijk voorbeeld" (components/checkout/PurchaseOptionsPopup.jsx ExampleVideo, which is not edited here). No account, no QR code
 * that can be redeemed, no gift or checkout logic.
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
// Same file as PurchaseOptionsPopup's EXAMPLE_VIDEO_SRC (not imported, so this page does not pull the checkout popup into its bundle).
const EXAMPLE_VIDEO_SRC = '/reveal/gift-reveal-example.mp4';

export function BrandDemoReveal({ open, onClose, t }) {
  const closeRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onCloseRef.current?.(); } };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={t('brand.common.demo_title')} className="fixed inset-0 z-[70] flex items-center justify-center bg-black" data-testid="brand-demo-video">
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={t('brand.common.demo_close')}
        className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] z-10 flex size-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        data-testid="brand-demo-close"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
      {failed ? (
        <p className="px-8 text-center text-sm text-white/80" role="alert">{t('brand.common.demo_error')}</p>
      ) : (
        <video src={EXAMPLE_VIDEO_SRC} autoPlay playsInline controls className="h-full max-h-[100dvh] w-full max-w-[100vw] object-contain" onError={() => setFailed(true)} data-testid="brand-demo-player" />
      )}
    </div>
  );
}
