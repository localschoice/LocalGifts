'use client';

/**
 * Tracking option B, mounted once in the customer root layout ((customer)/layout.js). Renders nothing at all when no tracking env
 * var is set. Otherwise it:
 *   - loads the stored cookie choice and shows ConsentBanner until one is made (or when "Cookie settings" is opened);
 *   - starts PostHog (cookieless until analytics consent) and sends an App Router-aware $pageview on every navigation;
 *   - injects the Meta Pixel only after marketing consent, and withdraws it again when consent is withdrawn;
 *   - identifies a signed-in customer by internal id only, and only with analytics consent.
 */
import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { TRACKING_ENABLED, ANALYTICS_AVAILABLE } from '@/lib/tracking/config';
import { useConsentStore, hasMarketingConsent } from '@/lib/tracking/consent';
import { captureLanding, persistAttribution, clearStoredAttribution } from '@/lib/tracking/attribution';
import { loadPosthog, applyAnalyticsConsent, posthogCapture, posthogIdentify, posthogReset } from '@/lib/tracking/posthog';
import { loadPixel, revokePixel, pixelTrack } from '@/lib/tracking/metaPixel';
import { sanitizeUrl, isPixelBlockedPath } from '@/lib/tracking/sanitize';
import { ConsentBanner } from './ConsentBanner';

function firePageView() {
  captureLanding();
  if (ANALYTICS_AVAILABLE) posthogCapture('$pageview', { $current_url: sanitizeUrl(window.location.href) });
  if (hasMarketingConsent() && !isPixelBlockedPath(window.location.pathname)) pixelTrack('PageView');
}

function PageViews() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => { firePageView(); }, [pathname, search]);
  return null;
}

function TrackingRuntime() {
  const consent = useConsentStore((s) => s.consent);
  const markLoaded = useConsentStore((s) => s.markLoaded);
  const { session } = useCustomerAuth();
  const customerId = session?.user?.id ?? null;
  const identified = useRef(null);
  const pixelOn = useRef(false);

  useEffect(() => {
    markLoaded();
    captureLanding();
    loadPosthog();
  }, [markLoaded]);

  // Consent changed (or was read at start): switch PostHog persistence, load or withdraw the Pixel, store or drop the first touch.
  useEffect(() => {
    const analytics = consent?.analytics === true;
    const marketing = hasMarketingConsent();
    loadPosthog().then(() => applyAnalyticsConsent(analytics));
    if (analytics || marketing) persistAttribution();
    else clearStoredAttribution();
    if (marketing && !pixelOn.current) {
      pixelOn.current = true;
      loadPixel();
      if (!isPixelBlockedPath(window.location.pathname)) pixelTrack('PageView'); // the page the choice was made on
    } else if (!marketing && pixelOn.current) {
      pixelOn.current = false;
      revokePixel();
    } else if (!marketing) {
      revokePixel(); // clears _fbp/_fbc left from an earlier, since withdrawn, consent
    }
  }, [consent]);

  // Identify by internal customer id only, with analytics consent; forget on sign-out or withdrawal.
  useEffect(() => {
    const analytics = consent?.analytics === true;
    if (customerId && analytics) {
      if (identified.current !== customerId) {
        identified.current = customerId;
        posthogIdentify(customerId);
      }
    } else if (identified.current) {
      identified.current = null;
      posthogReset();
    }
  }, [customerId, consent]);

  return (
    <>
      <Suspense fallback={null}><PageViews /></Suspense>
      <ConsentBanner />
    </>
  );
}

export function TrackingProvider({ children }) {
  return (
    <>
      {children}
      {TRACKING_ENABLED && <TrackingRuntime />}
    </>
  );
}
