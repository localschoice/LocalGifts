/**
 * Tracking option B - the one entry point the app uses (docs/client-reports/Tracking_Options.md).
 *
 *   track(name, props)    - PostHog event (cookieless before analytics consent) + the matching Meta Pixel event with marketing
 *                           consent. A no-op when no tracking env var is set.
 *   useTrackOnce(...)     - the same, once per mount (or once per gift_id), for "screen viewed" events.
 *   getTrackingPayload()  - the `tracking` object sent with a checkout intent or business sign-up, so the server can report a
 *                           verified purchase to Meta's Conversions API only when the visitor consented to marketing.
 *
 * Event names: give_opened, give_step_completed, give_results_shown, give_result_clicked, gift_detail_viewed, checkout_started,
 * payment_step_viewed, pay_clicked, business_signup_started, business_signup_completed (plus $pageview).
 */
import { useEffect, useRef } from 'react';
import { TRACKING_ENABLED, ANALYTICS_AVAILABLE } from './config';
import { getConsent, hasMarketingConsent } from './consent';
import { getAttribution, captureLanding } from './attribution';
import { posthogCapture } from './posthog';
import { pixelTrack, getMetaBrowserIds } from './metaPixel';
import { sanitizeUrl } from './sanitize';

export { openCookieSettings } from './consent';
export { TRACKING_ENABLED } from './config';

const euro = (cents) => (Number.isFinite(Number(cents)) ? Math.round(Number(cents)) / 100 : undefined);
const giftPixelData = (p) => ({
  content_ids: p.gift_id ? [String(p.gift_id)] : [],
  content_type: 'product',
  currency: 'EUR',
  ...(euro(p.value_cents) !== undefined ? { value: euro(p.value_cents) } : {}),
});

/** App event -> Meta standard event (only these reach Meta from the browser). */
const PIXEL_EVENTS = {
  gift_detail_viewed: (p) => ['ViewContent', giftPixelData(p)],
  checkout_started: (p) => ['InitiateCheckout', giftPixelData(p)],
  business_signup_completed: (p) => (p.event_id ? ['CompleteRegistration', { content_name: 'business_signup' }, p.event_id] : null),
};

function withSource(props) {
  const source = getAttribution();
  const out = { ...props };
  for (const [k, v] of Object.entries(source)) out[`first_touch_${k}`] = v;
  return out;
}

export function track(name, props = {}) {
  if (!TRACKING_ENABLED || typeof window === 'undefined') return;
  try {
    captureLanding();
    if (ANALYTICS_AVAILABLE) posthogCapture(name, withSource(props));
    if (hasMarketingConsent() && PIXEL_EVENTS[name]) {
      const mapped = PIXEL_EVENTS[name](props);
      if (mapped) pixelTrack(mapped[0], mapped[1], mapped[2]);
    }
  } catch { /* tracking never breaks the page */ }
}

/** Fires `name` once while `enabled`; again only if props.gift_id changes (a different Gift on the same screen). */
export function useTrackOnce(name, props, enabled = true) {
  const fired = useRef(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  const key = enabled ? `${name}:${props?.gift_id ?? ''}` : null;
  useEffect(() => {
    if (!key || fired.current === key) return;
    fired.current = key;
    track(name, latest.current ?? {});
  }, [key, name]);
}

/** null when tracking is off (nothing is added to the request). Device ids only with marketing consent. */
export function getTrackingPayload() {
  if (!TRACKING_ENABLED || typeof window === 'undefined') return null;
  try {
    captureLanding();
    const consent = getConsent();
    const marketing = hasMarketingConsent();
    const payload = { marketing_consent: marketing, analytics_consent: consent?.analytics === true, ...getAttribution() };
    if (marketing) {
      const { fbp, fbc } = getMetaBrowserIds();
      if (fbp) payload.fbp = fbp;
      if (fbc) payload.fbc = fbc;
      const url = sanitizeUrl(window.location.href);
      if (url) payload.event_source_url = url;
    }
    return payload;
  } catch {
    return null;
  }
}

/** Adds `tracking` to an API request body when tracking is on; returns the body unchanged otherwise. */
export function withTracking(body) {
  const tracking = getTrackingPayload();
  return tracking ? { ...(body ?? {}), tracking } : body;
}
