'use client';

/**
 * Gift Reveal V16 (client pack 17 Nov 2026, D01 + D02): physical slides 1 and 2 as ONE continuous scene.
 *
 *   slide 1  the closed ivory envelope ("Voor [name]" / "Van [sender]", thin burgundy ribbon, no hearts) -> the flap opens -> the card
 *            rises out of it -> the empty envelope falls away -> the very same card settles into its reading position
 *   slide 2  the card front types the occasion line (Admin copy, frozen on the Gift) -> holds ~2 s -> the same card turns ->
 *            the back types the sender's real message (video stamp only when a real video exists). Then nothing moves on its own:
 *            the recipient reads as long as they like, may view the front again ("Next" turns it back) and opens the Gift with the CTA.
 *
 * One DOM card from envelope to reverse: no replacement card, no white frame. The page copy (headline above the card) is the existing
 * V10 / V11 copy, unchanged; only how it arrives changed. A purchase for yourself uses automatic self-gift wording and never invents a
 * sender or a personal note (D07).
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, Heart, Play, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CARD_TIMING } from '@/lib/reveal/cardMotion';
import { useTypewriter } from '@/lib/reveal/useTypewriter';
import { haptic, HAPTIC } from '@/lib/reveal/haptics';
import './reveal-v10.css';

const ENVELOPE_PHASES = ['closed', 'flap', 'rising', 'away'];

function reducedMotion() {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function VideoStamp({ url, label, onPlay }) {
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(null);
  if (failed) return null; // a broken video never leaves a fake stamp behind
  const mm = duration != null ? `${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}` : null;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onPlay(url); }}
      aria-label={label}
      className="relative h-[64px] w-[52px] shrink-0 rotate-[3deg] overflow-hidden rounded-[4px] border-[3px] border-white bg-muted shadow-md outline-dashed outline-1 outline-offset-[-6px] outline-white/70 focus-visible:ring-2 focus-visible:ring-primary"
      data-testid="reveal-video-stamp"
    >
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        className="absolute inset-0 size-full object-cover"
        onError={() => setFailed(true)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
        aria-hidden="true"
        tabIndex={-1}
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-white shadow"><Play className="size-3.5 translate-x-px fill-current" aria-hidden="true" /></span>
      </span>
      {mm && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[9px] font-semibold text-white">{mm}</span>}
    </button>
  );
}

/** Typed text that already reserves its final size, so nothing below it jumps while it types. */
function Typed({ text, count, className, testId, accentSecondLine = false }) {
  const nl = accentSecondLine ? text.indexOf('\n') : -1;
  if (nl < 0) {
    return (
      <p className={className} data-testid={testId} data-typed={count >= text.length ? 'done' : 'typing'}>
        <span className="sr-only">{text}</span>
        <span aria-hidden="true">{text.slice(0, count)}</span>
        <span aria-hidden="true" className="invisible">{text.slice(count)}</span>
      </p>
    );
  }
  // #24: the main message's second line in brand red, typed straight after the first (same hierarchy as the card editor)
  const l1 = text.slice(0, nl); const l2 = text.slice(nl + 1);
  const c1 = Math.min(count, l1.length); const c2 = Math.max(0, count - nl - 1);
  return (
    <p className={className} data-testid={testId} data-typed={count >= text.length ? 'done' : 'typing'}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="block">{l1.slice(0, c1)}<span className="invisible">{l1.slice(c1)}</span></span>
      <span aria-hidden="true" className="block text-primary">{l2.slice(0, c2)}<span className="invisible">{l2.slice(c2)}</span></span>
    </p>
  );
}

/**
 * @param props.teaser        safe teaser payload (names, message, video, occasion_reveal)
 * @param props.copy          { front: {overline, headlineBlack, headlineAccent, description, label, text, from, footer}, back: {overline,
 *                            headlineBlack, headlineAccent, description, message}, envelope: {to, from} }
 * @param props.t             V10 copy dictionary (labels)
 * @param props.startAt       'envelope' (first opening) | 'card' (resume / preview tab 2)
 * @param props.onCardReady   the card stands in its reading position (the scene is now slide 2)
 * @param props.onUnwrap      the red CTA on the back
 * @param props.onPlayVideo   (url) => void
 * @param props.videoUrl      real video or null
 * @param props.occasionIcon  { src, alt, background } or null
 */
export function EnvelopeCardStage({ copy, t, startAt = 'envelope', onCardReady, onUnwrap, onPlayVideo, videoUrl, occasionIcon, emoji = null, cardless = false }) {
  const [phase, setPhase] = useState(startAt === 'card' ? 'card' : 'closed');
  const [side, setSide] = useState('front');
  const [backVisited, setBackVisited] = useState(false);
  const [backTyping, setBackTyping] = useState(false);
  const reduced = useRef(reducedMotion()).current;
  const readyCalled = useRef(startAt === 'card');

  const inEnvelope = ENVELOPE_PHASES.includes(phase);
  const front = useTypewriter(copy.front.text ?? '', phase === 'card');
  const back = useTypewriter(copy.back.message ?? '', backTyping);

  // Envelope -> card: one timed chain, each step a single CSS transition on the same elements.
  useEffect(() => {
    // Gift Flow V4.4: without a personal card the envelope only opens (neutral opening); no card rises, nothing is typed.
    if (cardless && phase !== 'closed') return undefined;
    const k = reduced ? 0 : 1;
    const next = {
      closed: ['flap', reduced ? 500 : CARD_TIMING.closedMs],
      flap: ['rising', CARD_TIMING.flapMs * k],
      rising: ['away', CARD_TIMING.riseMs * k],
      away: ['settle', CARD_TIMING.envelopeAwayMs * k],
      settle: ['card', CARD_TIMING.settleMs * k],
    }[phase];
    if (!next) return undefined;
    const id = setTimeout(() => {
      if (next[0] === 'flap') haptic(HAPTIC.flap);
      if (cardless) { setPhase('flap'); return; }
      setPhase(next[0]);
      if (next[0] === 'card' && !readyCalled.current) { readyCalled.current = true; onCardReady?.(); }
    }, next[1]);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the chain only follows the phase
  }, [phase]);

  // Typed front, held ~2 s, then the same card turns on its own (first time only; afterwards the recipient is in control).
  useEffect(() => {
    if (phase !== 'card' || side !== 'front' || backVisited || !front.done) return undefined;
    const id = setTimeout(() => turnTo('back'), CARD_TIMING.frontHoldMs);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- turnTo is stable in behaviour
  }, [phase, side, backVisited, front.done]);

  function turnTo(target) {
    if (target === side) return;
    haptic(HAPTIC.flip);
    if (target === 'back') {
      front.complete();
      setSide('back');
      if (!backVisited) {
        setBackVisited(true);
        // the message starts typing once the card has mostly turned
        setTimeout(() => setBackTyping(true), reduced ? 0 : Math.round(CARD_TIMING.flipMs * 0.6));
      }
    } else {
      setSide('front');
    }
  }

  function skipEnvelope() {
    if (!inEnvelope) return;
    if (cardless) { setPhase('flap'); return; }
    setPhase('card');
    if (!readyCalled.current) { readyCalled.current = true; onCardReady?.(); }
  }

  const mover = phase === 'closed' || phase === 'flap' ? 'lgr-card-mover--inside' : phase === 'rising' || phase === 'away' ? 'lgr-card-mover--risen' : '';
  const showHeader = !inEnvelope && phase !== 'settle';
  const onBack = side === 'back';
  const backReady = back.done || !copy.back.message;

  return (
    <>
      <main className="flex flex-1 flex-col pt-4" data-testid="reveal-card-scene" data-phase={phase} data-side={side}>
        {/* Back side top row: return to the front + the step indicator. Space stays reserved so the page never jumps. */}
        <div className={`flex items-center justify-between text-xs transition-opacity duration-300 ${onBack ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!onBack}>
          <button type="button" onClick={() => turnTo('front')} tabIndex={onBack ? 0 : -1} className="inline-flex items-center gap-0.5 text-muted-foreground hover:text-navy" data-testid="reveal-view-front">
            <ChevronLeft className="size-3.5" aria-hidden="true" />{t.viewFront}
          </button>
          <span className="font-bold text-primary">02 <span className="font-medium text-muted-foreground">/ 04</span></span>
        </div>

        {/* Page copy: front and back headlines share one grid cell and cross-fade with the turn. */}
        <div className={`mt-4 grid transition-opacity duration-500 ${showHeader ? 'opacity-100' : 'opacity-0'}`}>
          <div className={`[grid-area:1/1] transition-opacity duration-500 ${onBack ? 'opacity-0' : 'opacity-100'}`} aria-hidden={onBack}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary" data-testid="reveal-overline">{copy.front.overline}</p>
            {(copy.front.headlineBlack || copy.front.headlineAccent) && (
              <h1 className="mt-3 text-[30px] font-extrabold leading-[1.05] tracking-tight text-navy" data-testid="reveal-headline">
                <span className="block">{copy.front.headlineBlack}</span>
                <span className="block text-primary">{copy.front.headlineAccent}</span>
              </h1>
            )}
            {copy.front.description && <p className="mt-3 max-w-[17rem] text-sm leading-relaxed text-muted-foreground">{copy.front.description}</p>}
          </div>
          <div className={`[grid-area:1/1] transition-opacity duration-500 ${onBack ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!onBack}>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{copy.back.overline}</p>
            <h2 className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-navy">
              {copy.back.headlineBlack} <span className="text-primary">{copy.back.headlineAccent}</span>
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">{copy.back.description}</p>
          </div>
        </div>

        {/* The card (and, on slide 1, the envelope it lives in). */}
        <div className="relative mt-7">
          {phase !== 'card' && (
            <button
              type="button"
              onClick={skipEnvelope}
              aria-label={`${copy.envelope.to}. ${copy.envelope.from}`}
              className={`lgr-env ${phase !== 'closed' ? 'lgr-env--open' : ''} ${phase === 'away' || phase === 'settle' ? 'lgr-env--away' : ''}`}
              data-testid="reveal-envelope"
            >
              <span className="lgr-env-back" />
              <span className="lgr-env-edge" />
              <span className="lgr-env-flap" />
              <span className="lgr-env-pocket">
                <span className="lgr-env-text">
                  <span className={`lgr-env-to ${copy.envelope.to.length > 20 ? 'lgr-env-to--long' : ''}`} data-testid="reveal-envelope-to">{copy.envelope.to}</span>
                  <span className="lgr-env-from" data-testid="reveal-envelope-from">{copy.envelope.from}</span>
                </span>
                <span className="lgr-env-ribbon"><span className="lgr-env-knot" /></span>
              </span>
            </button>
          )}

          {!cardless && <div className={`lgr-card-mover ${mover} ${phase === 'settle' || phase === 'card' ? 'lgr-card-mover--front' : ''}`} data-testid="reveal-card">
            <div
              className={`lgr-flip ${onBack ? 'lgr-flip--back' : ''}`}
              onClick={() => { if (!onBack && !front.done) front.complete(); if (onBack && !back.done) back.complete(); }}
              data-testid="reveal-card-flip"
              data-side={side}
            >
              {/* Front */}
              <div className="lgr-card-face" aria-hidden={onBack} data-testid="reveal-card-front">
                <div className="lgr-card-inner flex flex-col justify-between">
                  <div>
                    <p className={`text-[10px] font-bold uppercase tracking-[0.18em] ${copy.front.personal ? 'text-primary' : 'text-muted-foreground'}`} data-testid="reveal-front-title">{copy.front.label}</p>
                    <Typed text={copy.front.text ?? ''} count={front.count} accentSecondLine={!!copy.front.personal} className="mt-3 whitespace-pre-line text-xl font-extrabold leading-snug text-navy" testId="reveal-front-text" />
                    {/* V16 copy library (2A): accent + closing appear once the two headline lines are typed. */}
                    {(copy.front.accent || copy.front.closing) && (
                      <div className={`transition-opacity duration-500 ${front.done ? 'opacity-100' : 'opacity-0'}`} data-testid="reveal-front-extra">
                        {copy.front.accent && <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-primary" data-testid="reveal-front-accent">{copy.front.accent}</p>}
                        {copy.front.closing && <p className="mt-1.5 text-sm text-navy/80" data-testid="reveal-front-closing">{copy.front.closing}</p>}
                      </div>
                    )}
                  </div>
                  <div className="mt-5 flex items-end justify-between gap-3">
                    <p className="text-sm text-muted-foreground" data-testid="reveal-card-from">{copy.front.from}</p>
                    {occasionIcon && (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: occasionIcon.background ?? '#FFF3F2' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- small local SVG, Admin-chosen per occasion */}
                        <img src={occasionIcon.src} alt={occasionIcon.alt ?? ''} className="size-6" data-testid="reveal-occasion-icon" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {/* Back */}
              <div className="lgr-card-face lgr-card-face--back" aria-hidden={!onBack} data-testid="reveal-card-back">
                <div className="lgr-card-inner relative flex flex-col">
                  <div className="flex shrink-0 items-start justify-between gap-3">
                    <div className="flex items-center gap-3 pt-1">
                      <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{copy.back.cardLabel ?? t.s2CardLabel}</p>
                      <svg width="56" height="14" viewBox="0 0 56 14" aria-hidden="true" className="text-muted-foreground/50"><path d="M0 3c7 0 7 4 14 4s7-4 14-4 7 4 14 4 7-4 14-4M0 10c7 0 7 4 14 4s7-4 14-4 7 4 14 4 7-4 14-4" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
                    </div>
                    {videoUrl && !inEnvelope && <VideoStamp url={videoUrl} label={t.videoStamp(copy.back.senderLabel)} onPlay={onPlayVideo} />}
                  </div>
                  <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1" tabIndex={onBack ? 0 : -1} aria-label={t.s2CardLabel}>
                    {/* the private message only enters the page once the card is out of the envelope (slide 2), never on slide 1 */}
                    <Typed text={inEnvelope ? '' : copy.back.message ?? ''} count={back.count} className="lgr-hand whitespace-pre-line break-words text-[16px] leading-[1.42] text-[#22262c] min-[400px]:text-[17px]" testId="reveal-message" />
                  </div>
                  {emoji
                    ? <span className="absolute bottom-2 right-2.5 text-lg leading-none" role="img" aria-label="emoji" data-testid="reveal-card-emoji">{emoji}</span>
                    : <Heart className="absolute bottom-3 right-3 size-3.5 text-[#7a1424]" aria-hidden="true" />}
                </div>
              </div>
            </div>
          </div>}
        </div>

        <p className={`mt-3 text-xs text-muted-foreground transition-opacity duration-500 ${showHeader && !onBack ? 'opacity-100' : 'opacity-0'}`} data-testid="reveal-footer">
          {copy.front.footer}
        </p>
      </main>

      {/* Controls. The area keeps its height in every state, so the CTA never jumps or gets cut off. */}
      <div className="sticky bottom-0 z-10 -mx-6 min-h-[76px] space-y-2 bg-white px-6 pb-[max(4px,env(safe-area-inset-bottom))] pt-4">
        {phase === 'card' && !onBack && !backVisited && (
          <button type="button" onClick={() => turnTo('back')} className="mx-auto flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-navy" data-testid="reveal-flip-card">
            <RotateCw className="size-4" aria-hidden="true" />{t.flipCard}
          </button>
        )}
        {phase === 'card' && !onBack && backVisited && (
          <Button onClick={() => turnTo('back')} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="reveal-next">
            {t.next}<ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        )}
        {cardless && (
          <Button onClick={onUnwrap} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="reveal-unwrap">
            {t.unwrap}<ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        )}
        {onBack && (
          <Button
            onClick={onUnwrap}
            disabled={!backReady}
            className={`h-12 w-full rounded-xl text-base font-semibold transition-opacity duration-300 ${backReady ? 'opacity-100' : 'opacity-0'}`}
            data-testid="reveal-unwrap"
          >
            {t.unwrap}<ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </>
  );
}
