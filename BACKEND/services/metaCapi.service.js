/**
 * services/metaCapi.service.js
 *
 * Meta Conversions API (tracking option B, docs/client-reports/Tracking_Options.md). The server reports two events to Meta:
 *   - Purchase: a Gift purchase Mollie verified, sent once from the webhook after the Gift is issued
 *     (controllers/lg.webhook.controller.js:processPaidLgGiftPurchase). event_id = the payments row id, so a browser Pixel event
 *     with the same id is dropped by Meta as a duplicate.
 *   - CompleteRegistration: a business sign-up (controllers/business.auth.controller.js:register). event_id = `business_signup:<partnerId>`.
 *
 * Off by default, in three layers:
 *   1. Nothing is sent unless META_PIXEL_ID and META_CAPI_ACCESS_TOKEN are both set.
 *   2. Nothing is sent unless the visitor gave MARKETING consent in the cookie banner. The consent travels with the order
 *      (`lg_checkout_intents.tracking`, migration 217) or with the sign-up request body.
 *   3. Every call is wrapped: a Meta outage, a timeout or a missing column only logs, it never throws into the webhook or sign-up.
 *
 * Privacy: the email is normalised (trim + lowercase) and SHA-256 hashed before it leaves this server; no name, phone or plain email is
 * ever sent. Meta requires fbp/fbc, the client IP and the user agent unhashed (they are not hashable identifiers in its API); those are
 * only stored and sent when the visitor gave marketing consent.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const DEFAULT_GRAPH_VERSION = 'v23.0';
const TIMEOUT_MS = 5000;
const MAX_STR = 200;
const SOURCE_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'qr', 'referrer_host', 'landing_path'];

/** Read at call time (not import time) so a test or a later env change is picked up. */
export function getMetaCapiConfig() {
  const pixelId = (process.env.META_PIXEL_ID || '').trim();
  const accessToken = (process.env.META_CAPI_ACCESS_TOKEN || '').trim();
  if (!pixelId || !accessToken) return null;
  return {
    pixelId,
    accessToken,
    version: (process.env.META_GRAPH_API_VERSION || DEFAULT_GRAPH_VERSION).trim(),
    testEventCode: (process.env.META_CAPI_TEST_EVENT_CODE || '').trim() || null,
  };
}

export function hashEmail(email) {
  if (typeof email !== 'string') return null;
  const normalised = email.trim().toLowerCase();
  if (!normalised) return null;
  return crypto.createHash('sha256').update(normalised).digest('hex');
}

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_STR) : null);

/**
 * Cleans the optional `tracking` object a client sends with a checkout intent or a business sign-up. Returns null when there is nothing
 * to store. Device identifiers (fbp, fbc, IP, user agent) are kept ONLY with marketing consent; the campaign source (UTM / QR) is
 * first-party and kept either way, so revenue per channel can be read from our own orders.
 *
 * @param {object|undefined} raw  - req.body.tracking
 * @param {object} [req]          - the Express request, for the client IP and user agent (marketing consent only)
 */
export function sanitizeTrackingInput(raw, req = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const marketing = raw.marketing_consent === true;
  const source = {};
  for (const key of SOURCE_KEYS) {
    const value = str(raw[key] ?? raw.source?.[key]);
    if (value) source[key] = value;
  }
  const out = {
    v: 1,
    marketing_consent: marketing,
    analytics_consent: raw.analytics_consent === true,
    captured_at: new Date().toISOString(),
  };
  if (Object.keys(source).length) out.source = source;
  if (marketing) {
    const fbp = str(raw.fbp);
    const fbc = str(raw.fbc);
    if (fbp) out.fbp = fbp;
    if (fbc) out.fbc = fbc;
    const ip = str(req?.ip);
    const ua = str(req?.get?.('user-agent'));
    if (ip) out.client_ip_address = ip;
    if (ua) out.client_user_agent = ua;
    const url = str(raw.event_source_url);
    if (url) out.event_source_url = url;
  }
  return out;
}

function buildUserData({ email, tracking }) {
  const userData = {};
  const em = hashEmail(email);
  if (em) userData.em = [em];
  if (tracking?.fbp) userData.fbp = tracking.fbp;
  if (tracking?.fbc) userData.fbc = tracking.fbc;
  if (tracking?.client_ip_address) userData.client_ip_address = tracking.client_ip_address;
  if (tracking?.client_user_agent) userData.client_user_agent = tracking.client_user_agent;
  return userData;
}

async function postEvent(config, event) {
  const body = { data: [event], access_token: config.accessToken };
  if (config.testEventCode) body.test_event_code = config.testEventCode;
  const res = await fetch(`https://graph.facebook.com/${config.version}/${config.pixelId}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ }
    throw new Error(`Meta CAPI responded ${res.status} ${detail}`);
  }
  return true;
}

/** Reads the intent's tracking column on its own, so the checkout's normal reads never depend on migration 217 being applied. */
async function loadIntentTracking(intent) {
  if (intent?.tracking !== undefined) return intent.tracking;
  if (!intent?.id) return null;
  const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('tracking').eq('id', intent.id).maybeSingle();
  if (error) return null; // e.g. column missing before migration 217: treated as "no consent"
  return data?.tracking ?? null;
}

/**
 * Purchase for a verified, just-issued Gift. Never throws.
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
export async function sendPurchaseEvent({ paymentRow, intent, paymentRowId, gift = null }) {
  try {
    const config = getMetaCapiConfig();
    if (!config) return { sent: false, reason: 'not_configured' };
    const tracking = await loadIntentTracking(intent);
    if (tracking?.marketing_consent !== true) return { sent: false, reason: 'no_consent' };

    const value = Number(paymentRow?.amount_cents ?? intent?.amount_cents ?? 0) / 100;
    const contentId = intent?.gift_template_id ?? gift?.id ?? null;
    const event = {
      event_name: 'Purchase',
      event_time: Math.floor(Date.now() / 1000),
      event_id: String(paymentRowId),
      action_source: 'website',
      user_data: buildUserData({ email: paymentRow?.customer_email ?? intent?.buyer_email, tracking }),
      custom_data: {
        currency: (intent?.currency || 'EUR').toUpperCase(),
        value,
        order_id: String(paymentRowId),
        ...(contentId ? { content_ids: [String(contentId)], content_type: 'product' } : {}),
      },
    };
    if (tracking.event_source_url) event.event_source_url = tracking.event_source_url;
    await postEvent(config, event);
    return { sent: true };
  } catch (err) {
    console.error('[metaCapi] Purchase event failed (non-fatal):', err.message);
    return { sent: false, reason: 'error' };
  }
}

/**
 * CompleteRegistration for a new business sign-up. `tracking` is the already-sanitised object (sanitizeTrackingInput). Never throws.
 * @returns {Promise<{sent: boolean, reason?: string}>}
 */
export async function sendCompleteRegistrationEvent({ partnerId, email, tracking }) {
  try {
    const config = getMetaCapiConfig();
    if (!config) return { sent: false, reason: 'not_configured' };
    if (tracking?.marketing_consent !== true) return { sent: false, reason: 'no_consent' };
    if (!partnerId) return { sent: false, reason: 'no_id' };
    const event = {
      event_name: 'CompleteRegistration',
      event_time: Math.floor(Date.now() / 1000),
      event_id: `business_signup:${partnerId}`,
      action_source: 'website',
      user_data: buildUserData({ email, tracking }),
      custom_data: { content_name: 'business_signup', status: 'registered' },
    };
    if (tracking.event_source_url) event.event_source_url = tracking.event_source_url;
    await postEvent(config, event);
    return { sent: true };
  } catch (err) {
    console.error('[metaCapi] CompleteRegistration event failed (non-fatal):', err.message);
    return { sent: false, reason: 'error' };
  }
}
