import Image from 'next/image';
import { LOGO_WIDTH } from '@/lib/brandAssets';

/**
 * The LocalGifts wordmark. Two artworks, used exactly as the client supplied them (mix-blend-multiply hides their white backdrop on
 * tinted surfaces):
 *   - `variant="consumer"` (default): public/brand/localgifts-logo.svg, the 13 Nov 2026 SVG (1505x460). Customer screens, the Reveal.
 *   - `variant="business"`: public/brand/localgifts-business-logo.png, the "localgifts BUSINESS" logo (client handoff 20 Nov 2026, #71),
 *     on every business-facing screen. Supplied as a 1600 px raster, trimmed of its white margin only (1589x454).
 * Width is the same for both, so a header keeps its layout when the artwork changes.
 *
 * `size="header"` (business mobile header, client brief 27 Nov 2026): the visible Business artwork is 32% of the viewport width, at most
 * 125 px (= 125 px at 390 px). The PNG keeps an 8 px margin of its 1589 px width, so the image is drawn that much wider.
 */
const ART = {
  consumer: { src: '/brand/localgifts-logo.svg', ratio: 460 / 1505, alt: 'LocalGifts' },
  business: { src: '/brand/localgifts-business-logo.png', ratio: 454 / 1589, alt: 'LocalGifts Business', artFraction: 1573 / 1589 },
};

export function Logo({ size = 'default', variant = 'consumer', className = '' }) {
  const art = ART[variant] ?? ART.consumer;
  const width = size === 'lg' ? 320 : 190;
  const height = Math.round(width * art.ratio);
  const style = size === 'header'
    ? { width: `calc(min(32vw, ${LOGO_WIDTH.businessHeaderPhone}px) / ${art.artFraction ?? 1})`, height: 'auto' }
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
