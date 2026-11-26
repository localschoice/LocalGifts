'use client';

/**
 * Public, interactive demo Gift Reveal (client request 25 Nov 2026: "an interactive demo Gift Reveal ... using the existing Reveal
 * functionality"). Opened from the brand page "Geef het op jouw manier" ("Pak zelf een cadeau uit"). It plays the SAME four-part Reveal
 * (envelope -> card -> gift box -> Gift) through GiftRevealPreview, the token-free entry point the sender preview and the Reveal-only
 * share page (SharedRevealScreen.jsx) use, with fixed sample data from lib/reveal/demoReveal.js. No token, no account, no network call:
 * it also works when the backend is down. The last page is the code-free preview voucher with a "Voorbeeld" marker; there is no QR code,
 * Gift code, claim, redeem or purchase action anywhere. Reduced motion is handled by the Reveal stages themselves.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RotateCcw, X, Sparkles } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftRevealPreview } from '@/components/reveal/v10/GiftRevealV10';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { buttonVariants } from '@/components/ui/button';
import { envelopeToCardMs } from '@/lib/reveal/cardMotion';
import { demoTeaser, demoVoucherCard, demoGiftSummary } from '@/lib/reveal/demoReveal';
import { cn } from '@/lib/utils';
import './demo-reveal.css';

/** Where "close" goes: the brand page the demo is opened from. */
export const DEMO_REVEAL_BACK_HREF = '/geef-het-op-jouw-manier';
// Same safety net as the sender preview (RevealPreviewOverlay): if slide 1 never hands over to the card, move on by itself.
const ENVELOPE_WATCHDOG_MS = envelopeToCardMs() + 2500;
const BAR_PX = 48;

export function DemoRevealScreen() {
  const { t, locale } = useLocalization();
  const loc = locale === 'en' ? 'en' : 'nl';
  const [slide, setSlide] = useState(1);
  const [sceneRun, setSceneRun] = useState(0);
  const [playKey, setPlayKey] = useState(0);

  const teaser = demoTeaser(loc, t('brand.demo.sender', 'Sanne'));
  const voucherCard = demoVoucherCard(loc);
  const summary = demoGiftSummary(loc);

  useEffect(() => {
    if (slide !== 1) return undefined;
    const id = setTimeout(() => setSlide((s) => (s === 1 ? 2 : s)), ENVELOPE_WATCHDOG_MS);
    return () => clearTimeout(id);
  }, [slide, sceneRun]);

  function onSlideChange(n) {
    if (n === 3) setPlayKey((k) => k + 1); // the box plays on its own, like the recipient's own Reveal
    setSlide(n);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }
  function replay() {
    setPlayKey(0);
    setSceneRun((k) => k + 1);
    setSlide(1);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }

  const marker = t('brand.demo.marker', 'Voorbeeld');
  return (
    <div
      className="lg-demo-reveal min-h-dvh bg-white"
      style={{ '--lg-demo-bar': `${BAR_PX}px`, '--lg-demo-marker': JSON.stringify(marker) }}
      data-testid="demo-reveal"
      data-slide={slide}
      lang={loc}
    >
      <div className="sticky top-0 z-30 border-b border-border/60 bg-white/95 backdrop-blur" style={{ height: BAR_PX }}>
        <div className="mx-auto flex h-full w-full max-w-md items-center justify-between gap-2 px-3">
          <Link
            href={DEMO_REVEAL_BACK_HREF}
            aria-label={t('brand.demo.close', 'Sluit het voorbeeld')}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="demo-reveal-close"
          >
            <X className="size-5" aria-hidden="true" />
          </Link>
          <p
            className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary"
            data-testid="demo-reveal-marker"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />{marker}
          </p>
          <CustomerLanguageToggle className="shrink-0" />
        </div>
      </div>

      <GiftRevealPreview
        sceneRun={sceneRun}
        slide={slide}
        onSlideChange={onSlideChange}
        teaser={teaser}
        voucherCard={voucherCard}
        gift={summary}
        locale={loc}
        playKey={slide === 3 ? playKey : 0}
      />

      {slide === 4 && (
        <div className="mx-auto max-w-md space-y-2.5 px-6 pb-[max(16px,env(safe-area-inset-bottom))]" data-testid="demo-reveal-end">
          <div className="rounded-2xl bg-[#FDF0EF] px-4 py-3 ring-1 ring-primary/10" data-testid="demo-reveal-note">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{marker}</p>
            <p className="mt-0.5 text-[13.5px] leading-snug text-navy">{t('brand.demo.note', 'Dit is een voorbeeld. Bij een echt cadeau staat hier alles klaar om het bij de zaak te gebruiken.')}</p>
          </div>
          <Link href="/discover" className={cn(buttonVariants(), 'h-12 w-full rounded-2xl text-base font-bold')} data-testid="demo-reveal-discover">
            {t('brand.demo.discover', 'Ontdek cadeaus')}
          </Link>
          <button
            type="button"
            onClick={replay}
            className="mx-auto flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="demo-reveal-replay"
          >
            <RotateCcw className="size-4" aria-hidden="true" />{t('brand.demo.replay', 'Opnieuw bekijken')}
          </button>
        </div>
      )}
    </div>
  );
}
