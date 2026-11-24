/**
 * PostHog (EU cloud). Loaded only when NEXT_PUBLIC_POSTHOG_KEY is set, as a separate chunk (dynamic import), so a build without the
 * key ships and runs none of it.
 *   - Without analytics consent: persistence 'memory' - no cookie, no localStorage; every page load is a new anonymous visitor.
 *   - With analytics consent: 'localStorage+cookie', so an earlier visit can be linked to a later sign-up or purchase.
 * No autocapture, no session recording, no surveys/toolbar/feature-flag requests, no extra scripts. Every URL is scrubbed (sanitize.js).
 */
import { POSTHOG_HOST, POSTHOG_KEY } from './config';
import { hasAnalyticsConsent } from './consent';
import { scrubEvent } from './sanitize';

let client = null;
let loading = null;

export function loadPosthog() {
  if (!POSTHOG_KEY || typeof window === 'undefined') return Promise.resolve(null);
  if (client) return Promise.resolve(client);
  loading ??= import('posthog-js')
    .then(({ default: posthog }) => {
      const consented = hasAnalyticsConsent();
      if (!consented) purgeStoredIds();
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        persistence: consented ? 'localStorage+cookie' : 'memory',
        person_profiles: 'identified_only',
        capture_pageview: false, // sent by TrackingProvider on every App Router navigation
        capture_pageleave: false,
        autocapture: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_heatmaps: false,
        capture_exceptions: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_web_experiments: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        respect_dnt: true,
        before_send: scrubEvent,
      });
      client = posthog;
      if (process.env.NEXT_PUBLIC_TRACKING_TEST_HOOK === '1') window.__lgPosthog = posthog; // local QA builds only (verify-posthog.mjs)
      return client;
    })
    .catch((err) => {
      console.warn('[tracking] PostHog could not load', err?.message);
      return null;
    });
  return loading;
}

/** Removes PostHog's own cookie and localStorage entries (left over from an earlier consent that has since been withdrawn). */
function purgeStoredIds() {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('ph_') || key.startsWith('__ph')) window.localStorage.removeItem(key);
  } catch { /* storage blocked */ }
  try {
    for (const part of document.cookie.split(';')) {
      const name = part.split('=')[0].trim();
      if (name.startsWith('ph_')) document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    }
  } catch { /* cookies blocked */ }
}

export function applyAnalyticsConsent(granted) {
  if (!client) return;
  if (granted) {
    client.set_config({ persistence: 'localStorage+cookie' });
  } else {
    client.reset(); // forget the visitor id and the identified customer
    client.set_config({ persistence: 'memory' });
    purgeStoredIds();
  }
}

export function posthogCapture(event, properties) {
  loadPosthog().then((ph) => ph?.capture(event, properties)).catch(() => {});
}

/** Internal customer id only (never email or name), and only with analytics consent. */
export function posthogIdentify(customerId) {
  if (!customerId || !hasAnalyticsConsent()) return;
  loadPosthog().then((ph) => ph?.identify(String(customerId))).catch(() => {});
}

export function posthogReset() {
  if (client) client.reset();
}
