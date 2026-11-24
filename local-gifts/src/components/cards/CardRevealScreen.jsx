'use client';

/**
 * Review-doc item 6 ("LG Card") — the recipient/owner-facing reveal +
 * ledger view. Direct user follow-up ("cards don't have the reveal
 * experience like we have in value and gift card where I see a closed
 * view tab to open") — this now gets the SAME closed→open unwrap
 * animation (item 10) a normal Gift has: a teaser/full split
 * (useCardRevealTeaserQuery vs useCardRevealQuery) so the balance/QR/
 * history never reach the browser before the recipient actually taps
 * Unwrap, same security posture RevealScreen.jsx's own split already
 * established, reusing the same real card art (revel-closed.png/
 * revel-open.png) and canvas-confetti technique — not a second visual
 * language invented for cards.
 *
 * Auto-claims once the teaser resolves for a signed-in customer — same
 * "if the recipient is already logged in, automatically save the gift"
 * behavior the normal Gift reveal flow has, independent of whether
 * they've unwrapped yet (claiming is about ownership, not about having
 * looked at the balance).
 */
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Heart, CheckCircle2, Clock3, Sparkles } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuro } from '@/lib/formatCustomer';
import { Skeleton } from '@/components/ui/skeleton';
import { InvalidLinkView } from '@/components/customer/InvalidLinkView';
import { CircularVideoPreview } from '@/components/reveal/CircularVideoPreview';
import { VideoPlayerModal } from '@/components/reveal/VideoPlayerModal';
import {
  useCardRevealTeaserQuery,
  useCardRevealQuery,
  useClaimReceivedCard,
} from '@/hooks/useLgCard';

const CLOSED_ART = { width: 1254, height: 1254 };
const OPEN_ART = { width: 1423, height: 1105 };

export function CardRevealScreen() {
  const { token } = useParams();
  const { t, locale } = useLocalization();
  const { session } = useCustomerAuth();

  const { data: teaser, isLoading: teaserLoading, isError: teaserError } = useCardRevealTeaserQuery(token);
  const claimCard = useClaimReceivedCard();
  const claimTriedRef = useRef(false);
  const [playingVideoUrl, setPlayingVideoUrl] = useState(null);

  const [unwrapped, setUnwrapped] = useState(() => {
    if (typeof window === 'undefined' || !token) return false;
    try {
      return sessionStorage.getItem(`lg-card-unwrapped-${token}`) === '1';
    } catch {
      return false;
    }
  });
  const [unwrapping, setUnwrapping] = useState(false);
  const { data: full, isLoading: fullLoading } = useCardRevealQuery(token, { enabled: unwrapped });

  useEffect(() => {
    if (claimTriedRef.current) return;
    if (!session || !teaser || !teaser.status) return;
    claimTriedRef.current = true;
    claimCard.mutate(token);
  }, [session, teaser, token, claimCard]);

  function handleUnwrap() {
    if (unwrapped) return;
    setUnwrapping(true);
    try {
      sessionStorage.setItem(`lg-card-unwrapped-${token}`, '1');
    } catch {
      // sessionStorage unavailable — unwrapping still works this visit.
    }
    setUnwrapped(true);
    // Same deliberate hold as the gift flow's own GiftArt — long enough
    // for the real flip/confetti/message animation to actually play.
    setTimeout(() => setUnwrapping(false), 2600);
  }

  if (teaserLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-6">
        <Skeleton className="mx-auto size-16 rounded-full" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }

  if (teaserError || !teaser) {
    return <InvalidLinkView heading={t('cards.reveal.not_found', 'This card link isn’t available')} footnote={t('cards.reveal.not_found_sub', 'Ask the sender to check the original email.')} />;
  }

  const videoModal = (
    <VideoPlayerModal
      videoUrl={playingVideoUrl}
      senderName={full?.sender_name || teaser?.sender_name}
      onClose={() => setPlayingVideoUrl(null)}
    />
  );

  if (!unwrapped) {
    return (
      <>
        <CardPreReveal
          teaser={teaser}
          t={t}
          unwrapping={unwrapping}
          onUnwrap={handleUnwrap}
          onPlayVideo={setPlayingVideoUrl}
        />
        {videoModal}
      </>
    );
  }

  // Held open via `unwrapping` even once `full` has already loaded —
  // same fix as the gift flow's own GiftArt: a fast connection could
  // otherwise skip straight to the full reveal before the animation gets
  // to play at all (confirmed to actually happen live, caught while
  // verifying the gift version of this exact flow).
  if (fullLoading || !full || unwrapping) {
    return (
      <>
        <CardPreReveal
          teaser={teaser}
          t={t}
          unwrapping
          onUnwrap={() => {}}
          onPlayVideo={setPlayingVideoUrl}
        />
        {videoModal}
      </>
    );
  }

  return (
    <>
      <CardFullReveal
        card={full}
        t={t}
        locale={locale}
        session={session}
        token={token}
        onPlayVideo={setPlayingVideoUrl}
      />
      {videoModal}
    </>
  );
}

// ─── Pre-reveal: closed → open card animation ───────────────────────────

function CardPreReveal({ teaser, t, unwrapping, onUnwrap, onPlayVideo }) {
  const confettiFiredRef = useRef(false);
  const displaySender = (!teaser.sender_name || teaser.sender_name.includes('@')) ? t('cards.reveal.someone', 'Someone') : teaser.sender_name;

  useEffect(() => {
    if (!unwrapping || confettiFiredRef.current) return;
    confettiFiredRef.current = true;
    let cancelled = false;
    import('canvas-confetti').then(({ default: confetti }) => {
      if (cancelled) return;
      confetti({
        particleCount: 90,
        spread: 80,
        startVelocity: 38,
        origin: { y: 0.45 },
        gravity: 1,
        scalar: 0.9,
        colors: ['#D4273A', '#F4E9DD', '#241611'],
      });
    });
    return () => { cancelled = true; };
  }, [unwrapping]);

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center lg:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#FBF1E6] to-background" />

      {/* Direct user request: a back button + clickable logo, both going
          to Discover, same as the full-reveal state below. */}
      <Link
        href="/discover"
        aria-label="Back"
        className="absolute left-4 top-4 flex size-9 items-center justify-center rounded-full bg-black/5 text-foreground transition-colors hover:bg-black/10"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
      </Link>

      <div className="w-full max-w-md px-6">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Link href="/home" aria-label="LocalGifts, Home">
            <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-8 w-auto object-contain mix-blend-multiply" />
          </Link>
          <div className="flex w-full max-w-60 items-center gap-2">
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.15em] text-primary">
              {teaser.is_gift === false
                ? t('cards.reveal.your_card', 'Your LocalGifts Card')
                : t('cards.reveal.gift_from', 'A gift from {sender}').replace('{sender}', displaySender)}
            </span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-extrabold leading-tight tracking-tight text-foreground">
            {teaser.is_gift === false
              ? t('cards.reveal.myself_headline', 'Your card is ready to open')
              : t('cards.reveal.waiting_headline', 'Something special is waiting for you{name}').replace('{name}', teaser.recipient_name ? `, ${teaser.recipient_name}` : '')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {teaser.is_gift === false
              ? t('cards.reveal.myself_sub', 'Tap to open your LocalGifts Card.')
              : t('cards.reveal.sent_sub', '{sender} sent you a LocalGifts Card.').replace('{sender}', displaySender)}
          </p>
        </div>

        <button
          type="button"
          onClick={onUnwrap}
          disabled={unwrapping}
          aria-label={t('cards.reveal.unwrap_cta', 'Open your card')}
          className="group relative mx-auto block w-full max-w-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4"
          style={{ aspectRatio: `${CLOSED_ART.width} / ${CLOSED_ART.height}`, perspective: 1000 }}
        >
          <AnimatePresence initial={false}>
            {!unwrapping ? (
              <motion.div
                key="closed"
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85, rotateY: 50, transition: { duration: 0.35, ease: 'easeIn' } }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
              >
                <Image
                  src="/revel-closed.png"
                  alt=""
                  fill
                  sizes="320px"
                  className="object-contain drop-shadow-xl transition-transform duration-300 group-hover:scale-[1.02] group-active:scale-95"
                  unoptimized
                  priority
                />
                {(teaser.personal_message || teaser.video_message_url) && (
                  <div className="absolute bottom-3 right-3 max-w-[70%] -rotate-3 rounded-xl bg-white/95 p-2.5 text-left shadow-lg ring-1 ring-black/10 backdrop-blur-xs">
                    <div className="flex items-center gap-2.5">
                      {teaser.video_message_url && (
                        <div className="shrink-0">
                          <CircularVideoPreview
                            videoUrl={teaser.video_message_url}
                            onPlay={() => onPlayVideo?.(teaser.video_message_url)}
                            sizeClass="size-11"
                            title={t('cards.reveal.play_video', 'Tap to play video')}
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-primary">
                          {teaser.video_message_url && !teaser.personal_message
                            ? (teaser.sender_name ? t('cards.reveal.video_from', 'A video message from {sender}').replace('{sender}', teaser.sender_name) : t('common.video_message', 'Video message'))
                            : t('cards.reveal.message_from', 'A message')}
                        </p>
                        {teaser.personal_message ? (
                          <p className="line-clamp-2 text-xs font-medium leading-snug text-foreground">{teaser.personal_message}</p>
                        ) : (
                          <p className="text-[11px] font-medium text-muted-foreground">{t('cards.reveal.play_video', 'Tap to play video')}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="open"
                className="absolute inset-0 flex items-center justify-center"
                initial={{ opacity: 0, scale: 0.85, rotateY: -50 }}
                animate={{ opacity: 1, scale: 1.08, rotateY: 0 }}
                transition={{ duration: 0.45, ease: 'easeOut', delay: 0.08 }}
              >
                <div className="relative w-full" style={{ aspectRatio: `${OPEN_ART.width} / ${OPEN_ART.height}` }}>
                  <Image src="/revel-open.png" alt="" fill sizes="340px" className="object-contain" unoptimized priority />
                  {/* Left-page perspective overlay — same geometry as RevealScreen.jsx */}
                  <motion.div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '7%',
                      width: '43%',
                      top: '8%',
                      height: '72%',
                      perspective: '320px',
                      perspectiveOrigin: '100% 50%',
                      pointerEvents: 'none',
                    }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.38, duration: 0.35 }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        transformOrigin: '100% 50%',
                        transform: 'rotateY(-28deg)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '10% 8% 14% 10%',
                        textAlign: 'center',
                        pointerEvents: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                        {teaser.video_message_url && (
                          <div style={{ pointerEvents: 'auto' }}>
                            <CircularVideoPreview
                              videoUrl={teaser.video_message_url}
                              onPlay={() => onPlayVideo?.(teaser.video_message_url)}
                              sizeClass="size-10"
                              title={t('cards.reveal.play_video', 'Tap to play video')}
                            />
                          </div>
                        )}
                        {teaser.personal_message ? (
                          <>
                            <p style={{ fontFamily: 'var(--font-sans)', fontSize: '7px', fontWeight: 700, fontStyle: 'italic', textTransform: 'uppercase', letterSpacing: '0.14em', color: '#C0392B', marginBottom: 3, textShadow: '0 1px 2px rgba(255,255,255,0.7)' }}>
                              {t('cards.reveal.message_from', 'A message')}
                            </p>
                            <p style={{ fontFamily: 'var(--font-sans)', fontSize: '10px', fontWeight: 400, fontStyle: 'italic', lineHeight: 1.5, color: '#3A2B1E', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden', textShadow: '0 1px 3px rgba(255,255,255,0.55)' }}>
                              {teaser.personal_message}
                            </p>
                          </>
                        ) : teaser.video_message_url ? (
                          <p style={{ fontFamily: 'var(--font-sans)', fontStyle: 'italic', fontSize: '9px', fontWeight: 600, color: '#C0392B', textShadow: '0 1px 2px rgba(255,255,255,0.5)' }}>
                            {teaser.sender_name ? t('cards.reveal.video_from', 'A video message from {sender}').replace('{sender}', teaser.sender_name) : t('common.video_message', 'Video message')}
                          </p>
                        ) : (
                          <p style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--font-sans)', fontStyle: 'italic', fontSize: '10px', fontWeight: 600, color: '#C0392B' }}>
                            <Sparkles style={{ width: 11, height: 11 }} aria-hidden="true" /> {t('cards.reveal.unwrapping', 'Opening…')}
                          </p>
                        )}
                      </div>
                    </div>
                  </motion.div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </button>

        {!unwrapping && (
          <button
            type="button"
            onClick={onUnwrap}
            className="mt-6 flex w-full items-center justify-center rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground shadow-lg transition-transform hover:scale-[1.01] active:scale-95"
          >
            {t('cards.reveal.unwrap_cta', 'Open your card')}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Full reveal: balance, QR, history ──────────────────────────────────

function CardFullReveal({ card, t, locale, session, token, onPlayVideo }) {
  // Direct user request: both the back button and the logo go to
  // Discover — same destination for both, matching the gift reveal
  // flow's own RevealPageHeader (logo always links to /discover there
  // too), rather than a plain router.back() that could land anywhere.
  return (
    <div className="mx-auto w-full max-w-lg pb-10">
      <header className="relative flex h-14 items-center gap-3 border-b bg-background px-4">
        <Link href="/discover" aria-label="Back" className="shrink-0">
          <ArrowLeft className="size-5" />
        </Link>
        <Link href="/home" aria-label="LocalGifts, Home" className="flex flex-1 items-center justify-center">
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-7 w-auto object-contain mix-blend-multiply" />
        </Link>
        <span className="size-5 shrink-0" aria-hidden="true" />
      </header>

      <div className="space-y-5 p-4">
        <div className="space-y-3 rounded-3xl bg-gradient-to-br from-primary to-primary/80 p-6 text-center text-primary-foreground shadow-lg">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{t('cards.reveal.balance_label', 'Remaining balance')}</p>
          <p className="text-4xl font-extrabold">{formatEuro(card.balance_cents)}</p>
          <p className="text-xs opacity-80">{t('cards.reveal.original_value', 'Original value {amount}').replace('{amount}', formatEuro(card.value_cents))}</p>
        </div>

        {(card.personal_message || card.video_message_url) && (
          <div className="rounded-2xl border bg-background p-4 text-sm shadow-sm">
            <div className="flex items-start gap-3.5">
              {card.video_message_url && (
                <div className="shrink-0 pt-0.5">
                  <CircularVideoPreview
                    videoUrl={card.video_message_url}
                    onPlay={() => onPlayVideo?.(card.video_message_url)}
                    sizeClass="size-14"
                    title={t('cards.reveal.play_video', 'Tap to play video')}
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Heart className="size-3.5 text-primary" aria-hidden="true" />{' '}
                  {card.video_message_url && !card.personal_message
                    ? (card.sender_name ? t('cards.reveal.video_from', 'A video message from {sender}').replace('{sender}', card.sender_name) : t('common.video_message', 'Video message'))
                    : t('cards.reveal.message_from', 'A message')}
                </p>
                {card.personal_message && (
                  <p className="mt-1 text-foreground/90">{card.personal_message}</p>
                )}
                {card.video_message_url && (
                  <p className="mt-1.5 text-xs font-medium text-primary flex items-center gap-1">
                    <span>▶</span> {t('cards.reveal.play_video', 'Tap to play video')}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {card.qr_code_base64 && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border bg-background p-5 shadow-sm">
            <p className="text-sm font-semibold">{t('cards.reveal.show_qr', 'Show this QR code at the register')}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a base64 data URI, not a Next/Image-optimizable remote asset, same pattern RevealScreen.jsx's own QR already uses */}
            <img src={card.qr_code_base64} alt="Redemption QR code" className="size-40" />
            <p className="font-mono text-xs text-muted-foreground">{card.gift_id_public}</p>
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-sm font-bold text-navy">{t('cards.reveal.history_title', 'Transaction history')}</h2>
          {card.redemptions.length === 0 ? (
            <p className="rounded-2xl bg-muted/20 p-4 text-center text-sm text-muted-foreground">
              {t('cards.reveal.no_history', 'No redemptions yet.')}
            </p>
          ) : (
            <ul className="space-y-2">
              {card.redemptions.map((r, i) => (
                <li key={i} className="flex items-center gap-3 rounded-2xl border bg-background p-3 shadow-sm">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy">{r.location_name ?? t('cards.reveal.unknown_location', 'A business')}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                      {new Date(r.redeemed_at).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-navy">-{formatEuro(r.amount_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!session && (
          <p className="text-center text-xs text-muted-foreground">
            {t('cards.reveal.save_hint', 'Sign in to save this card and find it easily later.')}{' '}
            <Link href={`/sign-in?next=${encodeURIComponent(`/cards/reveal/${token}`)}`} className="font-medium text-primary underline underline-offset-2">
              {t('cards.reveal.create_account', 'Create a free account')}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
