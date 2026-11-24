'use client';

/**
 * Gift Reveal V10, stage 3/4: the gift box. No copy, buttons or stepper on screen (the only control is a screen-reader / keyboard skip
 * that stays invisible until focused). Motion contract in lib/reveal/spinMotion.js: 21 accelerating turns (7,560°) with the V16 false
 * stop after turn 20 and a final beat, then the lid (with its bow) lifts fully clear to the side, a warm glow and a short confetti accent,
 * and the real issued voucher rises unobstructed out of the box, then page 4 opens on its own. Ribbon and bow in the logo red #EC0005 (client 20 Nov 2026; was burgundy, V16).
 *
 * Built in code (CSS 3D, transform-only, one requestAnimationFrame loop writing a single style property, no React re-render per frame)
 * from the pack's approved look: the client's MP4 is a visual reference only. Falls through to page 4 when the voucher cannot be
 * preloaded, when the device drops under ~20 fps in the first moments, or immediately for reduced motion.
 */
import { useEffect, useRef, useState } from 'react';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { SPIN_TOTAL_DEG, TIMING, completedTurns, spinAngle, falseStopProgress, finalBeatAngle, FALSE_STOP_TURNS } from '@/lib/reveal/spinMotion';
import { haptic, HAPTIC } from '@/lib/reveal/haptics';
import './reveal-v10.css';

const PRELOAD_TIMEOUT_MS = 3500;

function preloadImage(src) {
  if (!src) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => (img.decode ? img.decode().then(resolve, resolve) : resolve());
    img.onerror = reject;
    img.src = src;
  });
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

export function BowArt() {
  // Two satin loops, knot and tails; gradients give the ribbon its sheen. Drawn for the box, not traced from any artwork.
  // Client 20 Nov 2026: the official LocalGifts logo red #EC0005 (the brand SVG's own fill) is the ribbon colour; the lighter/darker stops
  // are the same red's sheen and shadow, so shape and lighting stay as approved.
  return (
    <svg viewBox="0 0 200 120" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lgrBowA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff4a50" /><stop offset="0.45" stopColor="#EC0005" /><stop offset="1" stopColor="#9e0004" /></linearGradient>
        <linearGradient id="lgrBowB" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff4a50" /><stop offset="0.45" stopColor="#EC0005" /><stop offset="1" stopColor="#9e0004" /></linearGradient>
        <radialGradient id="lgrKnot" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stopColor="#ff4a50" /><stop offset="1" stopColor="#a80004" /></radialGradient>
      </defs>
      <path d="M96 104 C70 108 40 112 22 118 L30 104 C50 98 74 96 96 96 Z" fill="#a80004" />
      <path d="M104 104 C130 108 160 112 178 118 L170 104 C150 98 126 96 104 96 Z" fill="#a80004" />
      <path d="M100 92 C80 60 34 30 16 52 C4 68 22 96 58 100 C76 102 92 98 100 92 Z" fill="url(#lgrBowA)" />
      <path d="M100 92 C120 60 166 30 184 52 C196 68 178 96 142 100 C124 102 108 98 100 92 Z" fill="url(#lgrBowB)" />
      <path d="M92 90 C76 70 44 50 30 60 C46 56 72 72 90 94 Z" fill="#5c0002" opacity="0.45" />
      <path d="M108 90 C124 70 156 50 170 60 C154 56 128 72 110 94 Z" fill="#5c0002" opacity="0.45" />
      <path d="M40 58 C52 54 70 62 84 76" stroke="#ffd3d4" strokeWidth="3" fill="none" opacity="0.55" strokeLinecap="round" />
      <path d="M160 58 C148 54 130 62 116 76" stroke="#ffd3d4" strokeWidth="3" fill="none" opacity="0.55" strokeLinecap="round" />
      <ellipse cx="100" cy="94" rx="14" ry="11" fill="url(#lgrKnot)" />
    </svg>
  );
}

// A short, restrained burst: 18 pieces fanning up and out from the opening, in the box's own colours.
const CONFETTI_COLORS = ['#7a1424', '#c9a24a', '#f3e6cf', '#a8323f', '#e2c27a', '#5e0f1b'];
const CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const a = (-160 + (140 / 17) * i) * (Math.PI / 180); // -160°..-20°: upwards fan
  const dist = 90 + ((i * 37) % 60);
  return { color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], x: Math.round(Math.cos(a) * dist), y: Math.round(Math.sin(a) * dist + 40), r: (i % 2 ? 1 : -1) * (180 + i * 23), d: (i % 4) * 40 };
});

function Face({ side, children }) {
  return <div className={`lgr-face lgr-face--${side}`}>{children}</div>;
}

/**
 * @param {object}   props.voucherCard  the issued voucher in card shape (lib/voucher/model fromIssuedVoucher), or null
 * @param {string}   props.locale
 * @param {boolean}  props.ready        the full Gift payload has arrived (the spin waits for it)
 * @param {Function} props.onDone       called once, when page 4 should show
 * @param {string}   props.skipLabel    accessible skip label
 */
export function GiftBoxStage({ voucherCard, locale, ready, onDone, skipLabel }) {
  const boxRef = useRef(null);
  const doneRef = useRef(false);
  const [phase, setPhase] = useState('idle'); // idle | spinning | stopped (false stop) | beat | faceon | open | rising | exit
  const [preloaded, setPreloaded] = useState(false);

  function finish() {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  }

  // Reduced motion: no spin at all, straight to the still page 4.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // Preload the real voucher artwork (offer photo + card fonts + box logo) before the motion starts; failure = static page 4.
  useEffect(() => {
    if (!ready || preloaded) return;
    let cancelled = false;
    const work = Promise.all([
      preloadImage(voucherCard?.imageUrl),
      preloadImage('/reveal/box-logo.png'),
      document.fonts?.ready ?? Promise.resolve(),
    ]);
    withTimeout(work, PRELOAD_TIMEOUT_MS)
      .then(() => { if (!cancelled) setPreloaded(true); })
      .catch(() => { if (!cancelled) finish(); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish is stable in effect (ref guarded)
  }, [ready, preloaded, voucherCard?.imageUrl]);

  // The spin: one rAF loop, angle = 7560° × p^1.7 up to turn 20, the false stop, then the final beat (turn 21) into face-on.
  // data-angle / data-turns let a test count the real revolutions; data-phase shows spinning -> stopped -> beat -> open -> rising.
  useEffect(() => {
    if (!preloaded || doneRef.current) return;
    const box = boxRef.current;
    if (!box) return;
    let raf = 0;
    let start = 0;
    let frames = 0;
    const timers = [];
    const pStop = falseStopProgress();
    const spinUntilMs = TIMING.spinMs * pStop;
    setPhase('spinning');

    const setAngle = (angle) => {
      box.style.transform = `rotateX(-14deg) rotateY(${angle}deg)`;
      box.dataset.angle = angle.toFixed(2);
      box.dataset.turns = String(completedTurns(angle));
    };

    const open = () => {
      setAngle(SPIN_TOTAL_DEG);
      box.dataset.spinDone = '1';
      setPhase('faceon'); // the 2D lid takes the 3D top's place, invisibly
      timers.push(setTimeout(() => { setPhase('open'); haptic(HAPTIC.open); }, 40));
      timers.push(setTimeout(() => setPhase('rising'), 40 + TIMING.voucherDelayMs));
      timers.push(setTimeout(() => setPhase('exit'), 40 + TIMING.voucherDelayMs + TIMING.voucherRiseMs + TIMING.voucherHoldMs));
      timers.push(setTimeout(finish, 40 + TIMING.voucherDelayMs + TIMING.voucherRiseMs + TIMING.voucherHoldMs + TIMING.exitMs));
    };

    let beatStart = 0;
    const beat = (now) => {
      if (!beatStart) beatStart = now;
      const q = Math.min(1, (now - beatStart) / TIMING.finalBeatMs);
      setAngle(finalBeatAngle(q));
      if (q < 1) { raf = requestAnimationFrame(beat); return; }
      open();
    };

    const tick = (now) => {
      if (!start) start = now;
      const elapsed = now - start;
      frames += 1;
      // A device that cannot keep up (under ~20 fps over the first 600 ms) skips to the still page instead of stuttering.
      if (elapsed > 600 && frames < 12) { finish(); return; }
      if (elapsed < spinUntilMs) { setAngle(spinAngle(elapsed / TIMING.spinMs)); raf = requestAnimationFrame(tick); return; }
      // The false stop: exactly FALSE_STOP_TURNS turns, the box stands still for a moment.
      setAngle(FALSE_STOP_TURNS * 360);
      setPhase('stopped');
      haptic(HAPTIC.falseStop);
      timers.push(setTimeout(() => { setPhase('beat'); raf = requestAnimationFrame(beat); }, TIMING.falseStopMs));
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once the artwork is ready
  }, [preloaded]);

  const faceOn = phase === 'faceon' || phase === 'open' || phase === 'rising' || phase === 'exit';
  const opened = phase === 'open' || phase === 'rising' || phase === 'exit';
  return (
    <div className={`lgr-stage3 relative flex flex-1 flex-col items-center justify-center ${phase === 'exit' ? 'lgr-stage3-exit' : ''}`} data-testid="reveal-stage-3" data-phase={phase}>
      <button
        type="button"
        onClick={finish}
        className="sr-only focus:not-sr-only focus:absolute focus:right-4 focus:top-2 focus:z-10 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-navy focus:shadow"
        data-testid="reveal-skip"
      >
        {skipLabel}
      </button>
      <div className="lgr-glow pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className={`relative ${faceOn ? 'lgr-faceon' : ''} ${opened ? 'lgr-open' : ''}`} aria-hidden="true" style={{ marginTop: 'calc(var(--box) * 0.5)' }}>
        <div className="lgr-inner-glow" />
        {opened && (
          <div className="lgr-confetti" style={{ top: 'calc(var(--box) * -0.05)' }} data-testid="reveal-confetti">
            {CONFETTI.map((c, i) => <i key={i} style={{ background: c.color, '--x': `${c.x}px`, '--y': `${c.y}px`, '--r': `${c.r}deg`, '--d': `${c.d}ms` }} />)}
          </div>
        )}
        <div className="lgr-rise-clip" style={{ zIndex: 3 }}>
          <div className={`lgr-rise ${phase === 'rising' || phase === 'exit' ? 'lgr-rise--up' : ''}`} data-testid="reveal-rising-voucher">
            {voucherCard && <VoucherCardFront card={voucherCard} locale={locale} className="rounded-[6%] shadow-xl" />}
          </div>
        </div>
        <div ref={boxRef} className="lgr-box" data-testid="reveal-box" data-angle="0" data-turns="0" style={{ transform: 'rotateX(-14deg) rotateY(0deg)' }}>
          {/* eslint-disable @next/next/no-img-element -- 3D faces need plain elements; the logo is a local static asset */}
          <Face side="front"><img className="lgr-logo" src="/reveal/box-logo.png" alt="" draggable={false} /></Face>
          <Face side="back"><img className="lgr-logo" src="/reveal/box-logo.png" alt="" draggable={false} /></Face>
          {/* eslint-enable @next/next/no-img-element */}
          <Face side="right"><span className="lgr-band lgr-band--v" /></Face>
          <Face side="left"><span className="lgr-band lgr-band--v" /></Face>
          <Face side="top">
            <span className="lgr-lid-cover absolute inset-0" style={{ background: 'inherit' }}>
              <span className="lgr-band lgr-band--v" />
              <span className="lgr-band lgr-band--h" />
            </span>
          </Face>
          <Face side="bottom" />
          <div className="lgr-bow">
            <div className="lgr-bow-plane lgr-bow-plane--a"><BowArt /></div>
            <div className="lgr-bow-plane lgr-bow-plane--b"><BowArt /></div>
          </div>
        </div>
        <div className={`lgr-lid ${faceOn ? 'lgr-lid--shown' : ''} ${opened ? 'lgr-lid--open' : ''}`} data-testid="reveal-lid">
          <div className="lgr-lid-bow"><BowArt /></div>
          <div className="lgr-lid-slab" />
        </div>
        <div className="lgr-shadow" />
      </div>
    </div>
  );
}
