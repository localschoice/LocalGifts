import Image from 'next/image';

/**
 * The LocalGifts wordmark. Two artworks, used exactly as the client supplied them (mix-blend-multiply hides their white backdrop on
 * tinted surfaces):
 *   - `variant="consumer"` (default): public/brand/localgifts-logo.svg, the 13 Nov 2026 SVG (1505x460). Customer screens, the Reveal.
 *   - `variant="business"`: public/brand/localgifts-business-logo.png, the "localgifts BUSINESS" logo (client handoff 20 Nov 2026, #71),
 *     on every business-facing screen. Supplied as a 1600 px raster, trimmed of its white margin only (1589x454).
 * Width is the same for both, so a header keeps its layout when the artwork changes.
 */
const ART = {
  consumer: { src: '/brand/localgifts-logo.svg', ratio: 460 / 1505, alt: 'LocalGifts' },
  business: { src: '/brand/localgifts-business-logo.png', ratio: 454 / 1589, alt: 'LocalGifts Business' },
};

export function Logo({ size = 'default', variant = 'consumer', className = '' }) {
  const art = ART[variant] ?? ART.consumer;
  const width = size === 'lg' ? 320 : 190;
  const height = Math.round(width * art.ratio);

  return (
    <Image
      src={art.src}
      alt={art.alt}
      width={width}
      height={height}
      priority
      className={`mix-blend-multiply ${className}`}
      data-logo={variant}
    />
  );
}
