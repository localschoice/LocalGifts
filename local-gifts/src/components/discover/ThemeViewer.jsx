'use client';

/**
 * Full-screen story viewer (brief 1 Dec 2026, #6 viewer / playback, #9 video slides, #10 collection links). Per slide: progress
 * segments, the business logo (Admin-approved Store Page logo, else initials) and name at the top left with the story title under it
 * (a link to the collection page, separate from the business), Sound (video only) beside ×, the photo or video as
 * background, the slide's text at its position (bottom left above the Gift button, or top right below the controls), the primary
 * "Bekijk cadeau" / "View gift" button to the slide's Gift and the secondary "Bekijk alle cadeaus" / "View all gifts" link.
 * Playback: a photo shows for 6 s, a video for its own duration (starts muted); timer and progress start once the media is visible.
 * Tap the left third / the rest to go back / forward; press and hold anywhere to pause, release to resume (client 25 Dec: no Pause
 * button). Controls and buttons never move the slides. Stories play on in sequence like Instagram: after the last slide `onEnd` runs
 * (the row opens the next story, or closes after the last one) and going back from the first slide runs `onStart` (previous story).
 * A story always opens on its first slide.
 * A slide counts as seen (lib/storyViews.js) once it played for at least half its time.
 * Photo-based, so it keeps its light-on-dark look in both themes (`theme-light`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWorld } from '@/hooks/useWorld';
import Link from 'next/link';
import { ChevronRight, Volume2, VolumeX, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { markSeen } from '@/lib/storyViews';

// Ring colours (brief 1 Dec 2026 #6): one colour per main category, purple only for a mixed story.
export const THEME_RING = { shops: '#FF1744', eat_drink: '#57CE00', experiences: '#FF7800', services_care: '#00A8EF', mixed: '#A855F7' };
export const VIEWED_RING = '#D4D4D8';
export const ringColor = (category) => THEME_RING[category] ?? '#FF1744';
const mix = (hex, to, amount) => {
  const n = parseInt(hex.slice(1), 16); const t = to === 'white' ? 255 : 0;
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * amount));
  return `rgb(${c.join(', ')})`;
};
/** Static glossy ring: a lighter tone at the top left, the colour itself, a darker tone at the bottom right. No multicolour. */
export const ringGradient = (category) => {
  const c = ringColor(category);
  return `linear-gradient(135deg, ${mix(c, 'white', 0.45)} 0%, ${c} 42%, ${c} 58%, ${mix(c, 'black', 0.28)} 100%)`;
};

export const PHOTO_MS = 6000;
const HOLD_MS = 220;

/** A tap zone: a short press calls onTap(dir); a press held longer than HOLD_MS pauses (onHold(true)) until it is released. */
function TapZone({ dir, label, testId, className, onTap, onHold }) {
  const timer = useRef(null);
  const held = useRef(false);
  const start = () => {
    clearTimeout(timer.current);
    held.current = false;
    timer.current = setTimeout(() => { held.current = true; onHold(true); }, HOLD_MS);
  };
  const end = (navigate) => {
    clearTimeout(timer.current);
    if (held.current) { held.current = false; onHold(false); return; }
    if (navigate) onTap(dir);
  };
  return (
    <button
      type="button"
      data-tapzone
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      className={`absolute inset-y-0 z-[5] cursor-default touch-none ${className}`}
      onPointerDown={start}
      onPointerUp={() => end(true)}
      onPointerLeave={() => end(false)}
      onPointerCancel={() => end(false)}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

const initialsOf = (name) => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '·';

export function ThemeViewer({ story, collectionHref, onClose, onEnd, onStart }) {
  const { t, locale } = useLocalization();
  // Kids world: the viewer renders in a portal (outside the Kids shell), so its Gift link is built for the Kids world here; Kids copy.
  const { kids, href } = useWorld();
  const pick = useCallback((v) => (locale === 'nl' ? v?.nl || v?.en : v?.en || v?.nl) || '', [locale]);
  const [index, setIndex] = useState(0);
  const [holding, setHolding] = useState(false); // press and hold
  const [readyFor, setReadyFor] = useState(null); // id of the slide whose media is visible
  const [muted, setMuted] = useState(true);
  const dialogRef = useRef(null);
  const fillRef = useRef(null);
  const videoRef = useRef(null);
  const elapsedRef = useRef(0);
  const seenRef = useRef(false);
  const closeRef = useRef(onClose);
  const endRef = useRef(onEnd);
  const startRef = useRef(onStart);
  useEffect(() => { closeRef.current = onClose; endRef.current = onEnd; startRef.current = onStart; }, [onClose, onEnd, onStart]);

  const slides = useMemo(() => story.posts ?? [], [story.posts]);
  const slide = slides[index];
  const isVideo = slide?.media_type === 'video';
  const ready = !!slide && readyFor === slide.id;
  const running = ready && !holding;

  const go = useCallback((d) => {
    setIndex((i) => {
      const n = i + d;
      // past the last slide: the next story (or close); before the first: the previous story (else stay on slide 1)
      if (n >= slides.length) { queueMicrotask(() => (endRef.current ?? closeRef.current)?.()); return i; }
      if (n < 0) { if (startRef.current) queueMicrotask(() => startRef.current?.()); return 0; }
      return n;
    });
  }, [slides.length]);

  // New slide: reset timer, progress and the "seen" flag; wait for the media to become visible.
  useEffect(() => {
    elapsedRef.current = 0;
    seenRef.current = false;
    if (fillRef.current) fillRef.current.style.transform = 'scaleX(0)';
  }, [index]);

  // One clock for photos (6 s) and videos (their own duration).
  useEffect(() => {
    if (!running || !slide) return undefined;
    let raf = 0;
    let last = performance.now();
    const video = videoRef.current;
    if (isVideo && video) video.play().catch(() => {});
    const tick = (nowTs) => {
      let progress;
      if (isVideo && video) {
        const dur = video.duration || slide.video_duration || 0;
        progress = dur ? video.currentTime / dur : 0;
        if (video.ended) progress = 1;
      } else {
        elapsedRef.current += nowTs - last;
        progress = elapsedRef.current / PHOTO_MS;
      }
      last = nowTs;
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${Math.min(1, progress)})`;
      if (!seenRef.current && progress >= 0.5) { seenRef.current = true; markSeen(story, slide.id); }
      if (progress >= 1) { go(1); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (isVideo && video && !video.ended) video.pause(); };
  }, [running, slide, isVideo, story, go]);

  // Lock the page behind the viewer; restoring it leaves Ontdek exactly where it was.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    dialogRef.current?.querySelector('[data-testid="theme-viewer-close"]')?.focus({ preventScroll: true });
    return () => { html.style.overflow = before; };
  }, []);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current?.(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); return; }
      if (e.key === 'Tab' && dialogRef.current) {
        const items = [...dialogRef.current.querySelectorAll('button:not([data-tapzone]), a[href]')].filter((el) => !el.disabled);
        if (!items.length) return;
        const first = items[0]; const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!dialogRef.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);

  // Warm the next photo so a tap shows it at once.
  useEffect(() => {
    const next = slides[index + 1];
    if (next && next.media_type !== 'video') { const img = new window.Image(); img.src = next.photo_url; }
  }, [index, slides]);

  if (!slide || typeof document === 'undefined') return null;
  const title = pick(story.name);
  const description = pick(slide.description);
  const top = slide.text_position === 'top_right';
  const business = slide.business ?? { name: slide.business_name };
  const iconBtn = 'flex size-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

  return createPortal(
    <div className="theme-light fixed inset-0 z-[100] flex items-center justify-center bg-black/90" data-testid="theme-viewer-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="theme-viewer"
        data-theme-id={story.id}
        data-post-id={slide.id}
        data-index={index}
        data-paused={holding ? '1' : '0'}
        className="relative h-dvh w-full select-none overflow-hidden bg-black [-webkit-touch-callout:none] sm:h-[min(calc(100dvh-2rem),860px)] sm:max-w-[430px] sm:rounded-3xl sm:shadow-2xl"
      >
        {isVideo ? (
          <video
            key={slide.id}
            ref={videoRef}
            src={slide.photo_url}
            muted={muted}
            playsInline
            preload="auto"
            onLoadedData={() => setReadyFor(slide.id)}
            onError={() => go(1)}
            className="absolute inset-0 size-full object-cover"
            data-testid="theme-post-video"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- the Gift's own photo from storage
          <img
            key={slide.id}
            src={slide.photo_url}
            alt=""
            ref={(el) => { if (el?.complete && el.naturalWidth) queueMicrotask(() => setReadyFor(slide.id)); }}
            onLoad={() => setReadyFor(slide.id)}
            onError={() => go(1)}
            className="absolute inset-0 size-full object-cover"
            data-testid="theme-post-photo"
          />
        )}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
        {top && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-black/55 to-transparent" />}

        {/* Tap zones (below the header, text and buttons): left third back, the rest forward; hold = pause. */}
        <TapZone dir={-1} label={t('themes.prev', 'Previous post')} testId="theme-viewer-prev" className="left-0 w-1/3" onTap={go} onHold={setHolding} />
        <TapZone dir={1} label={t('themes.next', 'Next post')} testId="theme-viewer-next" className="right-0 w-2/3" onTap={go} onHold={setHolding} />

        <div className="absolute inset-x-0 top-0 z-20 px-3 pt-[max(12px,env(safe-area-inset-top))]">
          <ol className="flex gap-1" aria-hidden="true" data-testid="theme-progress">
            {slides.map((s, i) => (
              <li key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                <span
                  ref={i === index ? fillRef : undefined}
                  className="block h-full w-full origin-left rounded-full bg-white"
                  style={{ transform: i < index ? 'scaleX(1)' : 'scaleX(0)' }}
                  data-done={i < index ? '1' : i === index ? 'active' : '0'}
                />
              </li>
            ))}
          </ol>
          <div className="mt-3 flex items-start gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-[13px] font-bold text-[#101622] ring-2 ring-white/80" data-testid="theme-post-logo">
              {business.logo_url
                // eslint-disable-next-line @next/next/no-img-element -- the business's approved Store Page logo
                ? <img src={business.logo_url} alt="" className="size-full object-contain" />
                : <span aria-hidden="true" data-testid="theme-post-initials">{initialsOf(business.name)}</span>}
            </span>
            <div className="min-w-0 flex-1 text-white [text-shadow:0_1px_2px_rgba(0,0,0,.45)]">
              <p className="truncate text-[15px] font-bold leading-tight" data-testid="theme-post-business">{business.name}</p>
              {collectionHref ? (
                <Link href={collectionHref} className="mt-0.5 inline-flex max-w-full items-center gap-0.5 truncate text-[12px] font-medium leading-tight text-white/90 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" data-testid="theme-viewer-name">
                  <span className="truncate">{title}</span><ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <p className="mt-0.5 truncate text-[12px] font-medium leading-tight text-white/90" data-testid="theme-viewer-name">{title}</p>
              )}
            </div>
            {isVideo && (
              <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? t('stories.sound_on', 'Sound on') : t('stories.sound_off', 'Sound off')} aria-pressed={!muted} className={iconBtn} data-testid="theme-viewer-sound">
                {muted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
              </button>
            )}
            <button type="button" onClick={() => closeRef.current?.()} aria-label={t('themes.close', 'Close')} className={iconBtn} data-testid="theme-viewer-close">
              <X className="size-6" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className={`pointer-events-none absolute z-10 px-5 text-white [text-shadow:0_1px_3px_rgba(0,0,0,.45)] ${top ? 'inset-x-0 top-[calc(max(12px,env(safe-area-inset-top))+76px)] flex flex-col items-end text-right' : 'inset-x-0 bottom-[calc(max(20px,env(safe-area-inset-bottom))+90px)]'}`}
          data-testid="theme-post-text"
          data-position={top ? 'top_right' : 'bottom_left'}
        >
          <h2 className="max-w-[17ch] text-[32px] font-extrabold leading-[1.05] tracking-tight sm:text-[34px]" data-testid="theme-post-headline">{pick(slide.headline)}</h2>
          {description && <p className="mt-2 max-w-[34ch] text-[15px] leading-snug text-white/95" data-testid="theme-post-description">{description}</p>}
        </div>

        <div className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] left-5 z-20 flex flex-col items-start gap-2">
          <Link
            href={href(`/gift/${slide.gift_id}`)}
            data-testid="theme-post-cta"
            className="inline-flex h-12 items-center gap-1.5 rounded-full bg-white px-5 text-[15px] font-bold text-[#101622] shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            {kids ? t('kids.story.view', 'Take a look') : t('stories.cta', 'View gift')}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
          {collectionHref && (
            <Link href={collectionHref} className="px-1 text-[13px] font-semibold text-white/90 underline underline-offset-2 [text-shadow:0_1px_2px_rgba(0,0,0,.5)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" data-testid="theme-post-all">
              {kids ? t('kids.story.all', 'See all ideas') : t('stories.view_all', 'View all gifts')}
            </Link>
          )}
        </div>
        <p className="sr-only" aria-live="polite" data-testid="theme-viewer-status">
          {t('themes.progress', 'Post {n} of {total}').replace('{n}', String(index + 1)).replace('{total}', String(slides.length))}
        </p>
      </div>
    </div>,
    document.body,
  );
}
