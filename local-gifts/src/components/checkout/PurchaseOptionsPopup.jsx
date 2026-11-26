'use client';

/**
 * The personalisation popup. 24 Nov 2026 handoff (#24): shown ONLY for Zelf ontvangen + Surprise + suitable for several people
 * (isMultiPersonSurprise); Cadeau versturen opens the editor directly, so the purchase-mode tabs and the send variant are gone. The red
 * "Maak een persoonlijke Gift Reveal" block keeps both routes (Stap voor stap / Zelf personaliseren); "Gift Reveal overslaan" goes
 * straight to checkout. No option is preselected.
 *
 * "Bekijk voorbeeld" plays a fullscreen MP4 of the complete four-part Gift Reveal; closing it returns to this same popup.
 *
 * @param props.open
 * @param props.mode        'self' (the only variant since 24 Nov 2026; 'send' copy kept for safety)
 * @param props.onChoose(flow)   flow = 'guided' | 'editor' | 'none'
 * @param props.onClose
 * @param props.busy        the chosen flow while navigation is in progress (locks the buttons)
 */
import { useEffect, useRef, useState } from 'react';
import { X, Gift, Play, Wand2, Pencil, ChevronRight, Lock, Loader2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { cn } from '@/lib/utils';

export const EXAMPLE_VIDEO_SRC = '/reveal/gift-reveal-example.mp4';

export function ExampleVideo({ onClose, t }) {
  const closeRef = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={t('pf.popup.watch', 'Watch preview')} className="fixed inset-0 z-[70] flex items-center justify-center bg-black" data-testid="pf-example-video">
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

export function PurchaseOptionsPopup({ open, mode = 'self', onChoose, onClose, busy = null }) {
  const { t } = useLocalization();
  const [video, setVideo] = useState(false);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('[data-testid=pf-example-video]')) onCloseRef.current?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;
  const v = mode === 'self' ? 'self' : 'send';
  const locked = !!busy;
  const choose = (flow) => { if (!locked) onChoose(flow); };
  const option = (flow, Icon, title, hint) => (
    <button
      type="button"
      onClick={() => choose(flow)}
      disabled={locked}
      className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:opacity-70"
      data-testid={`pf-choose-${flow}`}
    >
      {busy === flow ? <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden="true" /> : <Icon className="size-6 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-bold leading-tight">{title}</span>
        <span className="mt-0.5 block text-[13px] text-white/85">{hint}</span>
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </button>
  );

  return (
    <>
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 sm:items-center sm:p-6" onClick={() => !locked && onClose()} data-testid="pf-popup-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-popup-title"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-[#fbf8f7] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4 shadow-2xl sm:rounded-[28px]"
        data-testid="pf-popup"
        data-mode={v}
      >
        <button ref={closeRef} type="button" onClick={() => !locked && onClose()} aria-label={t('pf.popup.close', 'Close')} className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full text-navy hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="pf-popup-close">
          <X className="size-5" aria-hidden="true" />
        </button>

        <div className="mt-6 text-center">
          <Gift className="mx-auto size-9 text-primary" strokeWidth={1.8} aria-hidden="true" />
          <h2 id="pf-popup-title" className="mx-auto mt-2 max-w-[19rem] text-[22px] font-extrabold leading-tight text-navy" data-testid="pf-popup-title">{t(`pf.popup.${v}.title`)}</h2>
          <p className="mx-auto mt-2 max-w-[21rem] text-[15px] leading-snug text-navy/75">{t(`pf.popup.${v}.intro`)}</p>
        </div>

        <div className="mt-4 flex gap-3 rounded-2xl bg-[#fdeeee] p-3" data-testid="pf-example">
          <div className="w-[38%] shrink-0">
            <button type="button" onClick={() => setVideo(true)} className="block w-full overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={t('pf.popup.watch', 'Watch preview')} data-testid="pf-example-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element -- small local thumbnail */}
              <img src="/reveal/popup-envelope.jpg" alt="" className="aspect-[5/4] w-full scale-[1.04] object-cover" />
            </button>
            <button type="button" onClick={() => setVideo(true)} className="mt-2 inline-flex max-w-full items-center gap-1.5 text-left text-[12.5px] font-bold leading-tight text-[#b3122a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="pf-example-watch">
              {/* wraps under the thumbnail on narrow phones (it ran into the example text at 320 px) */}
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#b3122a] text-white"><Play className="size-3 fill-current" aria-hidden="true" /></span>
              {t('pf.popup.watch', 'Watch preview')}
            </button>
          </div>
          <div className="min-w-0">
            <p className="text-[17px] font-bold leading-snug text-navy">{t(`pf.popup.${v}.card`)}</p>
            <p className="mt-1.5 text-[13px] leading-snug text-navy/75">{t(`pf.popup.${v}.example`)}</p>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-2xl bg-gradient-to-b from-[#b8152d] to-[#94101f] shadow-lg" data-testid="pf-red-block">
          <p className="px-4 pt-4 text-center text-[17px] font-bold text-white">{t('pf.popup.red_title', 'Create a personal Gift Reveal')}</p>
          <div className="mt-1 divide-y divide-white/25">
            {option('guided', Wand2, t('pf.popup.guided', 'Guide me step by step'), t('pf.popup.guided_hint', 'We’ll walk you through it.'))}
            {option('editor', Pencil, t('pf.popup.editor', 'Personalise it myself'), t('pf.popup.editor_hint', 'Go straight to the editor.'))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => choose('none')}
          disabled={locked}
          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#b3122a]/70 bg-white px-4 text-[15px] font-bold text-[#b3122a] transition-colors hover:bg-[#fdeeee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-70"
          data-testid="pf-choose-none"
        >
          {busy === 'none' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {t('pf.popup.skip_reveal', 'Skip Gift Reveal')}
        </button>

        <div className="mt-4 flex items-center gap-3 px-1 text-[13px] leading-snug text-navy/75" data-testid="pf-popup-footer">
          <Lock className="size-5 shrink-0 text-navy/60" aria-hidden="true" />
          <span className="h-8 w-px shrink-0 bg-border" aria-hidden="true" />
          <span>{t(`pf.popup.${v}.footer`)}</span>
        </div>
      </div>
    </div>
    {/* outside the backdrop: closing the video must never also close the popup behind it */}
    {video && <ExampleVideo onClose={() => setVideo(false)} t={t} />}
    </>
  );
}
