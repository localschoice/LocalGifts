/**
 * lib/mollieAccounts.js
 *
 * Mollie Connect (8 Dec 2026): which Mollie account a payment is made on.
 *
 *   legacy   the old Locals Choice organization (MOLLIE_API_ACCESS_TOKEN, lib/mollie.js). Locals Choice always, and every LocalGifts
 *            payment made before the switch-over.
 *   lg       the LocalGifts platform account in the new "Local Gifts" organization (LG_MOLLIE_API_KEY): business subscriptions after
 *            the switch-over, and the account that receives the application fees.
 *   connect  the business's own Mollie account, reached with the OAuth token stored in mollie_connections (Gift purchases after the
 *            switch-over).
 *
 * The switch-over is a fixed date (client option A): MOLLIE_CONNECT_SWITCH_AT (ISO date-time). Not set = not switched; nothing changes.
 */
import crypto from 'node:crypto';
import { createMollieClient } from '@mollie/api-client';
import legacyClient from './mollie.js';

export const MOLLIE_ACCOUNT = Object.freeze({ LEGACY: 'legacy', LG: 'lg', CONNECT: 'connect' });

/** Client decision 8 Dec 2026: Gift purchases offer only iDEAL and Apple Pay. */
export const LG_GIFT_PAYMENT_METHODS = Object.freeze(['ideal', 'applepay']);

/** OAuth scopes asked from a business when it connects its Mollie account. */
export const CONNECT_SCOPES = Object.freeze([
  'payments.read', 'payments.write', 'refunds.read', 'refunds.write',
  'onboarding.read', 'organizations.read', 'profiles.read', 'profiles.write',
]);

export const MOLLIE_AUTHORIZE_URL = 'https://my.mollie.com/oauth2/authorize';

export { legacyClient };

let lgCache = null;
/** The LocalGifts platform account client, or null while LG_MOLLIE_API_KEY is not set. */
export function lgClient() {
  const key = process.env.LG_MOLLIE_API_KEY;
  if (!key) return null;
  if (lgCache?.key !== key) lgCache = { key, client: createMollieClient({ apiKey: key }) };
  return lgCache.client;
}

/** A client for one connected business (OAuth access token). */
export function connectClient(accessToken) {
  return createMollieClient({ accessToken });
}

/** Test mode follows the platform key: a test_ key means every Connect call runs in Mollie's test mode. */
export function connectTestmode() {
  return String(process.env.LG_MOLLIE_API_KEY ?? '').startsWith('test_');
}

/** The configured switch-over moment, or null. An unparsable value counts as not set. */
export function connectSwitchAt() {
  const raw = process.env.MOLLIE_CONNECT_SWITCH_AT;
  if (!raw) return null;
  const at = new Date(raw);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** True once the switch-over moment has passed and the LocalGifts platform key is configured. */
export function connectSwitchActive(now = new Date()) {
  const at = connectSwitchAt();
  return !!at && now >= at && !!lgClient();
}

/** The account new business subscriptions are created on. */
export function subscriptionAccount(now = new Date()) {
  return connectSwitchActive(now) ? MOLLIE_ACCOUNT.LG : MOLLIE_ACCOUNT.LEGACY;
}

/** Client for a platform-owned account ('legacy' | 'lg'). Falls back to legacy when the LG key is missing. */
export function platformClient(account) {
  return account === MOLLIE_ACCOUNT.LG ? (lgClient() ?? legacyClient) : legacyClient;
}

/** Webhook URL for a payment on the given account; the account travels as a query value (the webhook re-fetches from that account). */
export function webhookUrlFor(account) {
  const base = `${process.env.WEBHOOK_URL}/api/webhook/mollie`;
  return account === MOLLIE_ACCOUNT.LEGACY ? base : `${base}?account=${account}`;
}

export function connectConfigured() {
  return !!(process.env.MOLLIE_CONNECT_CLIENT_ID && process.env.MOLLIE_CONNECT_CLIENT_SECRET && process.env.MOLLIE_CONNECT_REDIRECT_URI);
}

// ─── token encryption ─────────────────────────────────────────────────────────

let keyCache = null;
function encKey() {
  const secret = process.env.MOLLIE_CONNECT_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) throw Object.assign(new Error('token_secret_missing'), { status: 503, code: 'connect_not_configured' });
  if (keyCache?.secret !== secret) {
    keyCache = { secret, key: Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('localgifts-mollie-connect'), Buffer.from('token'), 32)) };
  }
  return keyCache.key;
}

export function encryptSecret(plain) {
  if (plain == null) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.');
}

/** null when the value cannot be decrypted (server secret changed): the business reconnects. */
export function decryptSecret(stored) {
  if (!stored) return null;
  try {
    const [iv, tag, ct] = String(stored).split('.').map((p) => Buffer.from(p, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export const sha256 = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const notFound = (err) => err?.statusCode === 404 || err?.status === 404 || /not found|no .* exists|404/i.test(err?.message ?? '');

/**
 * Runs `fn(client)` on the LocalGifts platform account first, then on the legacy account when Mollie answers "not found". For objects
 * whose account is not stored (subscription attempts, Mollie customers / subscriptions made before or after the switch-over).
 */
export async function onPlatformAccounts(fn) {
  const lg = lgClient();
  if (lg) {
    try {
      return await fn(lg, MOLLIE_ACCOUNT.LG);
    } catch (err) {
      if (!notFound(err)) throw err;
    }
  }
  return fn(legacyClient, MOLLIE_ACCOUNT.LEGACY);
}
