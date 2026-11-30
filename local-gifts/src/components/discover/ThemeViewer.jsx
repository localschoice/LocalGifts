'use client';

/**
 * Full-screen theme post viewer (client brief 04 p1/p3). Per post: progress segments, the theme thumbnail + name, a storefront icon
 * with the business name and region, the Gift photo as background, the post's headline + short text as live text at its own position
 * (bottom left = just above the button, top left = below the header) and the "Bekijk deze Gift" / "View this Gift" button.
 * Tap right / left (or the arrow keys) for the next / previous post; past a theme's last post the next theme follows, past the last one
 * the viewer closes. × / Escape closes and returns to the same place on Discover (the page never navigates).
 * The slide is photo-based, so it keeps its own light-on-dark look in both themes (`theme-light`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ChevronRight, Store, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

// Ring colours = the category colours of lib/categoryColors.js (Shops red, Eat & Drink green, Experiences orange, Services blue).
export const THEME_RING = { shops: '#D62828', eat_drink: '#087B40', experiences: '#E96B00', services_care: '#0875B5' };
export const ringColor = (category) => THEME_RING[category] ?? '#EC0005';

export function ThemeSlide({ theme, post, index, total, regionName, pick, t, onClose }) {
  const description = pick(post.description);
  const top = post.text_position === 'top_left';
  const business = [post.business_name, regionName].filter(Boolean).join(' · ');
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- the Gift's own photo from storage */}
      <img src={post.photo_url} alt="" className="absolute inset-0 size-full object-cover" data-testid="theme-post-photo" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
      {top && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-black/55 to-transparent" />}

      <div className="absolute inset-x-0 top-0 z-20 px-3 pt-[max(12px,env(safe-area-inset-top))]">
        <ol className="flex gap-1" aria-hidden="true" data-testid="theme-progress">
          {Array.from({ length: total }).map((_, i) => (
            <li key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
              <span className={`block h-full rounded-full bg-white transition-[width] duration-300 ${i <= index ? 'w-full' : 'w-0'}`} data-done={i <= index ? '1' : '0'} />
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-center gap-2.5">
          <span className="size-9 shrink-0 rounded-full border-2 p-[1.5px]" style={{ borderColor: ringColor(theme.category) }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- theme thumbnail */}
            <img src={theme.thumbnail_url} alt="" className="size-full rounded-full object-cover" />
          </span>
          <div className="min-w-0 flex-1 text-white [text-shadow:0_1px_2px_rgba(0,0,0,.45)]">
            <p className="truncate text-[15px] font-bold leading-tight" data-testid="theme-viewer-name">{pick(theme.name)}</p>
            <p className="mt-0.5 flex items-center gap-1 text-[12px] leading-tight text-white/90" data-testid="theme-post-business">
              <Store className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{business}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('themes.close', 'Close')}
            data-testid="theme-viewer-close"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        className={`pointer-events-none absolute inset-x-0 z-10 px-5 text-white [text-shadow:0_1px_3px_rgba(0,0,0,.45)] ${top ? 'top-[calc(max(12px,env(safe-area-inset-top))+80px)]' : 'bottom-[calc(max(24px,env(safe-area-inset-bottom))+68px)]'}`}
        data-testid="theme-post-text"
        data-position={top ? 'top_left' : 'bottom_left'}
      >
        <h2 className="max-w-[17ch] text-[32px] font-extrabold leading-[1.05] tracking-tight sm:text-[34px]" data-testid="theme-post-headline">{pick(post.headline)}</h2>
        {description && <p className="mt-2 max-w-[34ch] text-[15px] leading-snug text-white/95" data-testid="theme-post-description">{description}</p>}
      </div>

      <Link
        href={`/gift/${post.gift_id}`}
        data-testid="theme-post-cta"
        className="absolute bottom-[max(24px,env(safe-area-inset-bottom))] left-5 z-20 inline-flex h-12 items-center gap-1.5 rounded-full bg-white px-5 text-[15px] font-bold text-[#101622] shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
      >
        {t('themes.cta', 'View this Gift')}
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </>
  );
}

export function ThemeViewer({ themes, startTheme = 0, regionName, onClose }) {
  const { t, locale } = useLocalization();
  const [pos, setPos] = useState({ theme: startTheme, post: 0 });
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const pick = useCallback((v) => (locale === 'nl' ? v?.nl || v?.en : v?.en || v?.nl) || '', [locale]);

  const theme = themes[pos.theme];
  const post = theme?.posts?.[pos.post];

  const next = useCallback(() => {
    setPos((p) => {
      const th = themes[p.theme];
      if (p.post < th.posts.length - 1) return { ...p, post: p.post + 1 };
      if (p.theme < themes.length - 1) return { theme: p.theme + 1, post: 0 };
      queueMicrotask(() => closeRef.current?.());
      return p;
    });
  }, [themes]);
  const prev = useCallback(() => {
    setPos((p) => {
      if (p.post > 0) return { ...p, post: p.post - 1 };
      if (p.theme > 0) return { theme: p.theme - 1, post: themes[p.theme - 1].posts.length - 1 };
      return p;
    });
  }, [themes]);

  // Lock the page behind the viewer; restoring it leaves Discover exactly where it was.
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
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); return; }
      if (e.key === 'Tab' && dialogRef.current) {
        const items = [...dialogRef.current.querySelectorAll('button, a[href]')].filter((el) => !el.disabled);
        if (!items.length) return;
        const first = items[0]; const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!dialogRef.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev]);

  // Warm the next photo so a tap shows it at once.
  useEffect(() => {
    const th = themes[pos.theme];
    const upcoming = th?.posts?.[pos.post + 1]?.photo_url ?? themes[pos.theme + 1]?.posts?.[0]?.photo_url;
    if (upcoming) { const img = new window.Image(); img.src = upcoming; }
  }, [pos, themes]);

  if (!theme || !post || typeof document === 'undefined') return null;
  const total = theme.posts.length;
  const name = pick(theme.name);

  return createPortal(
    <div className="theme-light fixed inset-0 z-[100] flex items-center justify-center bg-black/90" data-testid="theme-viewer-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('themes.viewer_label', 'Theme {name}').replace('{name}', name)}
        data-testid="theme-viewer"
        data-theme-id={theme.id}
        data-post-id={post.id}
        className="relative h-dvh w-full overflow-hidden bg-black sm:h-[min(calc(100dvh-2rem),860px)] sm:max-w-[430px] sm:rounded-3xl sm:shadow-2xl"
      >
        <ThemeSlide theme={theme} post={post} index={pos.post} total={total} regionName={regionName} pick={pick} t={t} onClose={() => closeRef.current?.()} />
        {/* Tap zones: left third = previous, the rest = next (under the header, text and button). */}
        <button type="button" onClick={prev} aria-label={t('themes.prev', 'Previous post')} data-testid="theme-viewer-prev" className="absolute inset-y-0 left-0 z-[5] w-1/3 cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70" />
        <button type="button" onClick={next} aria-label={t('themes.next', 'Next post')} data-testid="theme-viewer-next" className="absolute inset-y-0 right-0 z-[5] w-2/3 cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70" />
        <p className="sr-only" aria-live="polite" data-testid="theme-viewer-status">
          {t('themes.progress', 'Post {n} of {total}').replace('{n}', String(pos.post + 1)).replace('{total}', String(total))}
        </p>
      </div>
    </div>,
    document.body,
  );
}
