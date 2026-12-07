'use client';

/**
 * "Bekijk jouw Gift Reveal" (ONE MASTER 13 Nov 2026 §07, R1-R2): one fullscreen overlay with four slide tabs, the active V10 slide
 * built from the sender's live checkout draft, one contextual change action per slide and "Bekijk volledig" (the whole sequence, with
 * the box animation). Every change action goes back to the EXISTING field (occasion picker, message, video, Gift/amount selector):
 * there is no second editor. Slide 3 only plays on demand; switching tabs never starts it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X, Play, Pencil, Video, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GiftRevealPreview } from '@/components/reveal/v10/GiftRevealV10';
import { fromGiftPreview } from '@/lib/voucher/model';
import { envelopeToCardMs } from '@/lib/reveal/cardMotion';

// iPhone freeze (23 Nov 2026): if the envelope chain on slide 1 has not handed over by this time, the preview moves on by itself.
const ENVELOPE_WATCHDOG_MS = envelopeToCardMs() + 2500;

const SLIDES = [1, 2, 3, 4];

/**
 * @param props.onEdit  null = a sample preview (Self Receive V3 "Bekijk voorbeeld"): no change actions, only the playback controls
 * @param props.title   overrides the overlay title (e.g. "Voorbeelduitnodiging")
 */
export function RevealPreviewOverlay({ open, onClose, onEdit, form, gift, creditCents, occasionRow, senderName, locale, t, cardTeaser = null, title = null, testId = 'reveal-preview-overlay' }) {
  const [slide, setSlide] = useState(1);
  const [playKey, setPlayKey] = useState(0);
  const [fullRun, setFullRun] = useState(false);
  const [sceneRun, setSceneRun] = useState(0); // a new value restarts the envelope ("Bekijk volledig", or tab 1 again)
  const closeRef = useRef(null);
  const bodyRef = useRef(null);
  const loc = locale === 'en' ? 'en' : 'nl';

  // onClose is a new function on every parent render: keep it in a ref so focus / scroll lock run once per opening, not on every render.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);

  // every slide starts at its top, like the recipient's page
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [slide]);

  // #66 (19 Nov 2026): each slide is the recipient's own full-screen page (at least one phone screen tall), but here it sits between
  // the tabs and the action bar, so the envelope and the box fell below the edge. The slide keeps the recipient's exact layout and
  // proportions, and is only scaled down to the space the preview has, centred. Nothing of the recipient's Reveal itself changes.
  // 23 Nov 2026 (iPhone freeze): the fit used to follow a ResizeObserver on the slide and the scroll area. On iOS Safari the slide is
  // min-h-dvh and the visible height moves with the address bar, so that observer could keep firing and re-rendering the whole Reveal
  // while it played. Now the fit is measured once per slide (plus once after the first motion), and again only after a real window
  // resize (debounced). No observer, no feedback loop.
  const fitRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: null });
  const measure = useCallback(() => {
    const body = bodyRef.current;
    const inner = fitRef.current;
    if (!body || !inner) return;
    const natural = inner.offsetHeight; // layout height: the transform below never changes it
    const avail = body.clientHeight;
    if (!natural || !avail) return;
    const scale = Math.min(1, avail / natural);
    setFit((f) => (Math.abs(f.scale - scale) < 0.01 && Math.abs((f.height ?? 0) - natural) < 2 ? f : { scale, height: natural }));
  }, []);
  useLayoutEffect(() => {
    if (!open) return undefined;
    measure();
    const id = setTimeout(measure, 400);
    return () => clearTimeout(id);
  }, [open, slide, sceneRun, measure]);
  useEffect(() => {
    if (!open) return undefined;
    let id;
    const onResize = () => { clearTimeout(id); id = setTimeout(measure, 200); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => { clearTimeout(id); window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); };
  }, [open, measure]);

  // Watchdog: slide 1 normally hands over to slide 2 when the card stands (~3.9 s). If that never happens (the client's iPhone stalled
  // after the flap), move on anyway, so the preview can never hang on the envelope. Not for a skipped card: that envelope only opens.
  const cardless = cardTeaser?.card_enabled === false;
  useEffect(() => {
    if (!open || slide !== 1 || cardless) return undefined;
    const id = setTimeout(() => setSlide((s) => (s === 1 ? 2 : s)), ENVELOPE_WATCHDOG_MS);
    return () => clearTimeout(id);
  }, [open, slide, sceneRun, cardless]);

  const teaser = useMemo(() => ({
    occasion_reveal: occasionRow ? {
      key: occasionRow.key,
      copy: occasionRow.copy,
      name: { nl: occasionRow.label_nl, en: occasionRow.label_en },
      icon_asset: occasionRow.icon_asset,
      icon_background: occasionRow.icon_background,
    } : null,
    recipient_name: form.recipientName || null,
    sender_name: senderName || null,
    personal_message: form.personalMessage || null,
    video_message_url: form.videoMessageUrl || null,
    // Gift Flow V4.4: the card exactly as it will be frozen on the Gift (2A/2B texts, emoji, name on the card, card on/off).
    ...(cardTeaser ?? {}),
  }), [occasionRow, form.recipientName, form.personalMessage, form.videoMessageUrl, senderName, cardTeaser]);

  const isValue = gift?.type === 'value';
  const amountCents = isValue ? (creditCents ?? gift?.value_cents ?? null) : null;
  const voucherCard = useMemo(() => (gift ? fromGiftPreview({ ...gift, is_flexible_value: false, value_cents: amountCents ?? gift.value_cents, show_value_on_voucher: false }, loc) : null), [gift, amountCents, loc]);
  const summary = {
    businessName: gift?.location?.name ?? '',
    city: gift?.location?.city?.name ?? '',
    isValue,
    amountCents,
    offerTitle: loc === 'en' ? gift?.title_en || gift?.title_nl : gift?.title_nl || gift?.title_en,
  };

  if (!open) return null;

  const labels = {
    1: t('checkout.reveal_preview.tab1', 'Opening'),
    2: t('checkout.reveal_preview.tab2', 'Card'),
    3: t('checkout.reveal_preview.tab3', 'Unwrapping'),
    4: t('checkout.reveal_preview.tab4', 'Your Gift'),
  };
  function goTo(n, { fromFullRun = false } = {}) {
    // A tab switch never starts (or resumes) the box: slide 3 rests until "Play animation" / "View full".
    if (!fromFullRun) { setFullRun(false); setPlayKey(0); }
    if (n === 1 && !fromFullRun) setSceneRun((k) => k + 1);
    setSlide(n);
  }
  // Inner "Open je kaart" / "Draai de kaart om" buttons move through the slides; during "Bekijk volledig" slide 3 then plays itself.
  function onInnerSlideChange(n) {
    if (n === 3 && fullRun) setPlayKey((k) => k + 1);
    goTo(n, { fromFullRun: fullRun });
  }
  function startFullRun() {
    setFullRun(true);
    setPlayKey(0);
    setSceneRun((k) => k + 1);
    setSlide(1);
  }
  const edit = (kind) => { onClose(); onEdit?.(kind); };
  const editable = typeof onEdit === 'function';

  // V9 (3 Dec 2026): a Gift with an Invitation previews the invitation; its changes go back to the Invitation editor (Front / Invitation tab)
  const invitation = !!cardTeaser?.invitation;
  const allActions = invitation ? {
    1: [{ key: 'invite-front', icon: Pencil, label: t('gi.tab.front', 'Front'), onClick: () => edit('invite-front') }],
    2: [{ key: 'invite-details', icon: Pencil, label: t('gi.tab.invite', 'Invitation'), onClick: () => edit('invite-details') }],
    3: [{ key: 'play', icon: Play, label: playKey > 0 ? t('checkout.reveal_preview.replay', 'Play again') : t('checkout.reveal_preview.play', 'Play animation'), onClick: () => { setFullRun(false); setPlayKey((k) => k + 1); } }],
    4: [],
  } : {
    1: [{ key: 'occasion', icon: Sparkles, label: t('checkout.reveal_preview.change_occasion', 'Change occasion'), onClick: () => edit('occasion') }],
    2: [
      { key: 'message', icon: Pencil, label: t('checkout.reveal_preview.edit_message', 'Edit message'), onClick: () => edit('message') },
      { key: 'video', icon: Video, label: t('checkout.reveal_preview.edit_video', 'Video'), onClick: () => edit('video') },
    ],
    3: [
      { key: 'play', icon: Play, label: playKey > 0 ? t('checkout.reveal_preview.replay', 'Play again') : t('checkout.reveal_preview.play', 'Play animation'), onClick: () => { setFullRun(false); setPlayKey((k) => k + 1); } },
    ],
    // Client answer 5 (19 Nov 2026): the sender edits only the Opening and the Card; the box and Gift slides have no edit button.
    4: [],
  };
  const actions = editable ? allActions : Object.fromEntries(Object.entries(allActions).map(([n, list]) => [n, list.filter((a) => a.key === 'play')]));
  const heading = title || t('checkout.reveal_preview.title', 'Your Gift Reveal');

  return (
    <div role="dialog" aria-modal="true" aria-label={heading} className="theme-light fixed inset-0 z-50 flex flex-col bg-background text-foreground" data-testid={testId}>
      <div className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-md items-center gap-2 px-3 pt-2">
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('checkout.reveal_preview.close', 'Close')} className="flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="reveal-preview-close">
            <X className="size-5" aria-hidden="true" />
          </button>
          <p className="flex-1 text-center text-[15px] font-extrabold text-navy" data-testid="reveal-preview-title">{heading}</p>
          <span className="size-10" aria-hidden="true" />
        </div>
        <div role="tablist" aria-label={heading} className="mx-auto grid max-w-md grid-cols-4 gap-1.5 px-3 pb-2.5 pt-2">
          {SLIDES.map((n) => (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={slide === n}
              onClick={() => goTo(n)}
              className={`flex flex-col items-center rounded-xl px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${slide === n ? 'bg-accent text-primary' : 'bg-muted text-navy hover:bg-muted/70'}`}
              data-testid={`reveal-preview-tab-${n}`}
            >
              <span className="text-[11px] font-bold tabular-nums">{n}/4</span>
              <span className="w-full truncate text-[11px] font-semibold">{labels[n]}</span>
            </button>
          ))}
        </div>
      </div>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden" data-testid="reveal-preview-body">
        {/* the recipient's bottom bar is sticky to their screen; in the fitted slide everything is already visible, so it sits in place */}
        <div className="[&_.sticky]:static [&_[data-logo-link]]:pointer-events-none" style={fit.height ? { height: Math.ceil(fit.height * fit.scale) } : undefined} data-testid="reveal-preview-fit" data-scale={fit.scale.toFixed(3)}>
          <div ref={fitRef} style={{ transform: fit.scale < 1 ? `scale(${fit.scale})` : undefined, transformOrigin: 'top center' }}>
            <GiftRevealPreview sceneRun={sceneRun} slide={slide} onSlideChange={onInnerSlideChange} teaser={teaser} voucherCard={voucherCard} gift={summary} locale={loc} playKey={slide === 3 ? playKey : 0} />
          </div>
        </div>
      </div>

      <div className="border-t border-border bg-background px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5">
        <div className="mx-auto flex max-w-md flex-wrap items-center gap-2">
          {actions[slide].map((a) => (
            <Button key={a.key} type="button" variant="outline" onClick={a.onClick} className="h-11 flex-1 gap-1.5 rounded-xl text-sm font-bold" data-testid={`reveal-preview-action-${a.key}`}>
              <a.icon className="size-4" aria-hidden="true" /> {a.label}
            </Button>
          ))}
          <Button type="button" onClick={startFullRun} className="h-11 flex-1 gap-1.5 rounded-xl text-sm font-bold" data-testid="reveal-preview-full">
            <Play className="size-4" aria-hidden="true" /> {t('checkout.reveal_preview.full', 'View full')}
          </Button>
        </div>
      </div>
    </div>
  );
}
