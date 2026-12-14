'use client';

/**
 * LocalGifts 1.0 section 6 + A1 - the FRONT COVER of a Gift Card. A card with clean art (art version + code) renders ArtFront; a card sold before A1
 * keeps the drawn one: premium themed background, a subtle LocalGifts logo watermark, a large dynamic
 * title and an optional short subtitle. One component for all nine templates (the `theme` key picks the colours and the decorative icons);
 * everything that varies (title, subtitle) is live text, never baked into artwork. Sizes use container-query units (cqw), so the same
 * component renders a large cover, a thumbnail in the template picker, or the recipient's closed card without any size prop.
 */
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Give3Icon } from '@/lib/give3Icons';
import { cardArtUrl, cardTitleSize, cardTitleWidth } from '@/lib/giftCards';
import { cardArtFor, themeFor } from './giftCardThemes';
import './giftcard.css';

/** A1: clean art with the live text set over it. `thumb` = the small file for the picker. Without the art file the text stays readable on the card's own colour. */
function ArtFront({ layout, artVersion, code, title, subtitle, thumb, className, testId }) {
  const [broken, setBroken] = useState(false);
  const url = (file) => cardArtUrl(artVersion, code, file);
  const ink = broken ? { color: '#FFFFFF' } : { color: layout.title };
  return (
    <div className={cn('w-full [container-type:inline-size]', className)}>
      <div data-testid={testId} data-card={code} className="gc-front relative aspect-[3/4] w-full overflow-hidden shadow-lg ring-1 ring-black/10" style={{ borderRadius: '3cqw', backgroundColor: broken ? '#27272A' : layout.bg }}>
        {!broken && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url(thumb ? 'thumb.webp' : 'front-md.webp')}
            srcSet={thumb ? undefined : `${url('front-md.webp')} 600w, ${url('front.webp')} 1086w`}
            sizes={thumb ? undefined : '(min-width: 640px) 320px, 90vw'}
            loading={thumb ? 'lazy' : 'eager'}
            decoding="async"
            alt=""
            onError={() => setBroken(true)}
            className="absolute inset-0 size-full object-cover"
          />
        )}
        {!thumb && !broken && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/greeting-cards/${artVersion}/lg-watermark.png`} alt="" aria-hidden="true" className="pointer-events-none absolute select-none" style={{ right: '6.7cqw', bottom: '5cqw', width: '10.4cqw', opacity: 0.2 }} />
        )}
        <div className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center" style={{ left: '50%', top: `${layout.y}%`, width: `${layout.w}%`, ...ink }}>
          <h3 className="gc-serif text-balance [overflow-wrap:anywhere]" style={{ fontSize: `${cardTitleSize(title) * (layout.scale ?? 1)}cqw`, lineHeight: 1.12, fontWeight: layout.weight, maxWidth: `${cardTitleWidth(title)}cqw` }} data-testid={testId ? `${testId}-title` : undefined}>{title}</h3>
          {subtitle && <span aria-hidden="true" className="block" style={{ marginTop: '2.6cqw', width: '33cqw', height: 'max(1px, 0.22cqw)', backgroundColor: broken ? '#FFFFFF' : layout.rule }} />}
          {subtitle && <p className="gc-sans [overflow-wrap:anywhere]" style={{ marginTop: '2cqw', fontSize: '3.2cqw', lineHeight: 1.3 }} data-testid={testId ? `${testId}-subtitle` : undefined}>{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}

export function GiftCardFront({ theme, title, subtitle, className, testId, artVersion = null, code = null, thumb = false }) {
  const layout = cardArtFor(artVersion, code);
  if (layout) return <ArtFront layout={layout} artVersion={artVersion} code={code} title={title} subtitle={subtitle} thumb={thumb} className={className} testId={testId} />;
  const th = themeFor(theme);
  const [i0, i1, i2, i3] = th.icons;
  return (
    <div className={cn('w-full [container-type:inline-size]', className)}>
      <div
        data-testid={testId}
        data-theme={theme}
        className="relative aspect-[4/5] w-full overflow-hidden text-white shadow-lg ring-1 ring-black/10"
        style={{ borderRadius: '7cqw', backgroundImage: `linear-gradient(155deg, ${th.from}, ${th.to})` }}
      >
        <div aria-hidden="true" className="absolute inset-0" style={{ background: `radial-gradient(circle at 22% 14%, ${th.glow}66, transparent 55%)` }} />
        <div aria-hidden="true" className="absolute inset-0" style={{ background: 'radial-gradient(circle at 85% 95%, rgba(0,0,0,0.18), transparent 50%)' }} />
        <Give3Icon icon={i0} aria-hidden="true" className="absolute opacity-[0.15]" strokeWidth={1.4} style={{ width: '30cqw', height: '30cqw', left: '-4cqw', top: '7cqw', transform: 'rotate(-14deg)' }} />
        <Give3Icon icon={i1} aria-hidden="true" className="absolute opacity-[0.13]" strokeWidth={1.4} style={{ width: '34cqw', height: '34cqw', right: '-5cqw', top: '24cqw', transform: 'rotate(12deg)' }} />
        <Give3Icon icon={i2} aria-hidden="true" className="absolute opacity-[0.13]" strokeWidth={1.4} style={{ width: '20cqw', height: '20cqw', left: '9cqw', bottom: '26cqw', transform: 'rotate(8deg)' }} />
        <Give3Icon icon={i3} aria-hidden="true" className="absolute opacity-[0.2]" strokeWidth={1.6} style={{ width: '11cqw', height: '11cqw', right: '12cqw', bottom: '30cqw' }} />

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center" style={{ padding: '0 9cqw 8cqw' }}>
          <h3 className="font-extrabold text-balance drop-shadow-sm [overflow-wrap:anywhere]" style={{ fontSize: '12.5cqw', lineHeight: 1.05, letterSpacing: '-0.02em' }}>{title}</h3>
          {subtitle && <p className="font-medium text-balance text-white/90" style={{ marginTop: '3.5cqw', fontSize: '4.6cqw', lineHeight: 1.3 }}>{subtitle}</p>}
        </div>

        {/* subtle watermark: the logo turned white, very low opacity */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/localgifts-logo-trim.svg" alt="" aria-hidden="true" className="pointer-events-none absolute left-1/2 -translate-x-1/2 select-none brightness-0 invert" style={{ bottom: '9cqw', width: '26cqw', opacity: 0.28 }} />
      </div>
    </div>
  );
}
