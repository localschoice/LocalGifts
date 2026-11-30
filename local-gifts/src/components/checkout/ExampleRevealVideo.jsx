'use client';

/**
 * The example Gift Reveal (a fullscreen MP4 of the complete four-part Reveal, public/reveal/gift-reveal-example.mp4). Opened from
 * "Bekijk voorbeeld" on Step 3 of Zelf ontvangen (checkout brief 02, 30 Nov 2026); moved here from the retired purchase popup.
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export const EXAMPLE_VIDEO_SRC = '/reveal/gift-reveal-example.mp4';

export function ExampleRevealVideo({ onClose, t }) {
  const closeRef = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey, true); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={t('pf.popup.watch', 'View example')} className="fixed inset-0 z-[70] flex items-center justify-center bg-black" data-testid="pf-example-video">
      <button ref={closeRef} type="button" onClick={onClose} aria-label={t('pf.popup.video_close', 'Close the example')} className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] z-10 flex size-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" data-testid="pf-example-close">
        <X className="size-5" aria-hidden="true" />
      </button>
      {failed ? (
        <p className="px-8 text-center text-sm text-white/80" role="alert">{t('pf.popup.video_error', 'The example video could not be played.')}</p>
      ) : (
        <video src={EXAMPLE_VIDEO_SRC} autoPlay playsInline controls className="h-full max-h-[100dvh] w-full max-w-[100vw] object-contain" onError={() => setFailed(true)} data-testid="pf-example-player" />
      )}
    </div>
  );
}
