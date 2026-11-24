/**
 * Tracking option B (docs/client-reports/Tracking_Options.md): which tools are switched on. Everything is OFF unless its env var is set
 * at build time. With none set there is no banner, no script and no request: the published "no cookies" policy stays true.
 */
export const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY || '';
export const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com';
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '';

export const ANALYTICS_AVAILABLE = !!POSTHOG_KEY;
export const MARKETING_AVAILABLE = !!META_PIXEL_ID;
/** True when at least one tool is configured: only then is there anything to consent to. */
export const TRACKING_ENABLED = ANALYTICS_AVAILABLE || MARKETING_AVAILABLE;
