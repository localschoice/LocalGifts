'use client';

/**
 * The Reveal-only share link (client brief 23 Nov 2026, section 10, "Self Receive with Gift Reveal"): the buyer keeps the redeemable Gift
 * and can show or share THIS link. It plays the same four-part Gift Reveal (Opening, Card, Unwrapping, Your Gift) from
 * GET /api/lg/reveal-share/:token, which by construction carries no secure Gift link, QR code, Gift code, balance or claim; slide 4 shows the
 * code-free preview voucher (lib/voucher/model fromGiftPreview, the same one the sender's preview uses). Nothing here can claim, manage or
 * redeem the Gift.
 */
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Lock } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftRevealPreview } from '@/components/reveal/v10/GiftRevealV10';
import { VideoPlayerModal } from '@/components/reveal/VideoPlayerModal';
import { fromGiftPreview } from '@/lib/voucher/model';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

export function SharedRevealScreen() {
  const { token } = useParams();
  const { t, locale } = useLocalization();
  const loc = locale === 'en' ? 'en' : 'nl';
  const { data, error, isLoading } = useQuery({
    queryKey: ['reveal-share', token],
    queryFn: () => lgCustomerApi.revealShare(token).then((r) => r.data),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });
  const [slide, setSlide] = useState(1);
  const [sceneRun, setSceneRun] = useState(0);
  const [playKey, setPlayKey] = useState(0);
  const [videoUrl, setVideoUrl] = useState(null);
  // 30 Nov 2026 (checkout brief 02): the Reveal recipient opened the link from their email (?via=email). Marks the Reveal as opened, once;
  // the Gift itself is never touched. The buyer's own views (the share card, no ?via) never count.
  const openedSent = useRef(false);
  const ready = data?.status === 'ok';
  useEffect(() => {
    if (!ready || openedSent.current || typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('via') !== 'email') return;
    openedSent.current = true;
    lgCustomerApi.revealShareOpened(token).catch(() => {});
  }, [ready, token]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md space-y-4 p-6 pt-16" data-testid="share-loading">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="aspect-[4/3] w-full rounded-3xl" />
      </div>
    );
  }
  if (error || !data || data.status !== 'ok') {
    const gone = error?.response?.status === 410;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-8 text-center" data-testid={gone ? 'share-unavailable' : 'share-not-found'}>
        <h1 className="text-xl font-extrabold text-navy">{t('pf.share.page_title', 'Gift Reveal')}</h1>
        <p className="text-sm text-muted-foreground">{gone ? t('pf.share.unavailable', 'This Gift Reveal is no longer available.') : t('pf.share.not_found', 'This Gift Reveal link is not valid.')}</p>
      </main>
    );
  }

  const g = data.gift ?? {};
  const isValue = g.type === 'value';
  const teaser = {
    occasion_reveal: data.occasion_reveal ?? null,
    recipient_name: data.recipient_name ?? null,
    sender_name: data.sender_name ?? null,
    personal_message: data.personal_message ?? null,
    video_message_url: data.video_message_url ?? null,
    card_enabled: true,
    card_copy: data.card_copy ?? null,
    card_emoji: data.card_emoji ?? null,
    card_display_name: data.card_display_name ?? null,
    invitation: data.invitation ?? null, // V9 (3 Dec 2026): a Gift with an Invitation opens as that invitation, then the code-free Gift
  };
  const voucherCard = fromGiftPreview({ type: g.type, value_cents: g.value_cents, title_nl: g.title_nl, title_en: g.title_en, business_name: g.business_name, city: g.city }, loc);
  const summary = {
    businessName: g.business_name ?? '',
    city: g.city ?? '',
    isValue,
    amountCents: isValue ? g.value_cents ?? null : null,
    offerTitle: loc === 'en' ? g.title_en || g.title_nl : g.title_nl || g.title_en,
  };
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

  return (
    <div className="min-h-dvh bg-white" data-testid="share-reveal" data-slide={slide}>
      <GiftRevealPreview
        sceneRun={sceneRun}
        slide={slide}
        onSlideChange={onSlideChange}
        teaser={teaser}
        voucherCard={voucherCard}
        gift={summary}
        locale={loc}
        playKey={slide === 3 ? playKey : 0}
        onPlayVideo={(url) => setVideoUrl(url || teaser.video_message_url)}
      />
      {slide === 4 && (
        <div className="mx-auto max-w-md space-y-3 px-6 pb-[max(24px,env(safe-area-inset-bottom))]">
          <Button type="button" variant="outline" onClick={replay} className="h-12 w-full gap-2 rounded-2xl text-base font-bold" data-testid="share-replay">
            <RotateCcw className="size-4" aria-hidden="true" /> {t('pf.share.replay', 'Watch again')}
          </Button>
          <p className="flex items-start gap-2 text-[13px] leading-snug text-muted-foreground" data-testid="share-view-only">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('pf.share.view_only', 'You are viewing a shared Gift Reveal. The Gift itself stays with the person who arranged it.')}
          </p>
        </div>
      )}
      {videoUrl && <VideoPlayerModal videoUrl={videoUrl} senderName={teaser.sender_name ?? ''} onClose={() => setVideoUrl(null)} />}
    </div>
  );
}
