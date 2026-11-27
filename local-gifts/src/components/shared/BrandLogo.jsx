/**
 * Consumer brand artwork with a light and a dark file (lib/brandAssets.js). Both are rendered; CSS (globals.css .brand-art-*) shows the
 * one matching the theme, so there is no flash and no hydration difference. The files are cropped to the artwork, so `width` is the
 * visible artwork width the client brief measures. `width` may be any CSS length (e.g. "min(30vw, 117px)").
 */
import { CONSUMER_LOGO, LOADING_LOGO } from '@/lib/brandAssets';

const ART = { logo: { ...CONSUMER_LOGO, alt: 'LocalGifts' }, slogan: LOADING_LOGO };

export function BrandLogo({ art = 'logo', width, alt, className = '', testId }) {
  const a = ART[art] ?? ART.logo;
  const style = { width, height: 'auto', aspectRatio: `${1 / a.ratio}` };
  const label = alt ?? a.alt;
  return (
    <span role="img" aria-label={label} className={`inline-flex shrink-0 ${className}`} style={{ width }} data-testid={testId} data-brand-art={art}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static SVGs; both files load so the theme switch is instant */}
      <img src={a.light} alt="" aria-hidden="true" className="brand-art-light block max-w-none" style={style} draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={a.dark} alt="" aria-hidden="true" className="brand-art-dark max-w-none" style={style} draggable={false} />
    </span>
  );
}
