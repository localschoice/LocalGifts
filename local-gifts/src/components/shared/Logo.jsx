import Image from 'next/image';
import { LOGO_WIDTH } from '@/lib/brandAssets';

/**
 * The LocalGifts wordmark, from the client's official logo pack (14 Dec 2026, transparent SVGs):
 *   - `variant="consumer"` (default): public/brand/localgifts-logo.svg, the pack's wordmark inside the original 1505x460 artwork box
 *     (same margin as before, so every fixed-height usage keeps its size). Customer screens, the Reveal.
 *   - `variant="business"`: public/brand/localgifts-business-logo.svg, the pack's "localgifts BUSINESS" logo, cropped to the artwork
 *     (1583x439), on every business-facing screen.
 * Width is the same for both, so a header keeps its layout when the artwork changes.
 *
 * `size="header"` (business mobile header, client brief 27 Nov 2026): the visible Business artwork is 32% of the viewport width, at most
 * 125 px (= 125 px at 390 px).
 */
const ART = {
  consumer: { src: '/brand/localgifts-logo.svg', ratio: 460 / 1505, alt: 'LocalGifts' },
  business: { src: '/brand/localgifts-business-logo.svg', ratio: 439 / 1583, alt: 'LocalGifts Business' },
};

export function Logo({ size = 'default', variant = 'consumer', className = '' }) {
  const art = ART[variant] ?? ART.consumer;
  const width = size === 'lg' ? 320 : 190;
  const height = Math.round(width * art.ratio);
  const style = size === 'header'
    ? { width: `min(32vw, ${LOGO_WIDTH.businessHeaderPhone}px)`, height: 'auto' }
    : undefined;

  return (
    <Image
      src={art.src}
      alt={art.alt}
      width={width}
      height={height}
      priority
      style={style}
      className={`mix-blend-multiply ${className}`}
      data-logo={variant}
    />
  );
}
