/**
 * Full-screen loading screen (client brief "Header, navigation & logos", 27 Nov 2026): the logo with the slogan, centred, 240 px wide and
 * never closer than 24 px to the screen edges. Inline loading indicators in buttons, lists and forms stay as they are.
 * The artwork is LOADING_LOGO in lib/brandAssets.js (one place to swap in the client's 06_logo_met_slogan_wit.svg).
 */
import { BrandLogo } from './BrandLogo';
import { LOGO_WIDTH } from '@/lib/brandAssets';

export function FullScreenLoader({ fixed = false, className = '', testId = 'fullscreen-loader' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid={testId}
      className={`${fixed ? 'fixed inset-0 z-50' : 'min-h-dvh w-full'} flex items-center justify-center bg-background px-6 ${className}`}
    >
      <BrandLogo art="slogan" width={`min(${LOGO_WIDTH.loading}px, calc(100vw - 48px))`} testId="loading-logo" />
    </div>
  );
}
