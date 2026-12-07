/**
 * services/lg.giftReceiptCode.service.js
 *
 * Gift security (proposal 4 Dec 2026, client approval 7 Dec 2026): a Gift the buyer shares themselves (delivery_mode 'share') gets a
 * six-digit Receipt code after payment. The Gift link alone no longer opens it.
 *
 *  - The code is separate from the redemption code (gift_code / QR) and never redeems anything. It is stored as a keyed hash (verification)
 *    plus an encrypted copy (so the signed-in sender can see it again in Given); both keys come from a server secret outside the database.
 *  - A correct code gives that browser/device a session token (kept in browser storage, sent as the X-Gift-Access header and checked here
 *    on every request). Valid 30 days, never beyond the Gift's validity; afterwards the same, still valid code can simply be entered again.
 *    Another device always needs the code.
 *  - Five wrong entries -> 15 minutes wait (services/rateLimit.service.js, per Gift and per IP). After RECEIPT_CODE_MAX_FAILED wrong entries
 *    of one code the code is locked and the sender must make a new one.
 *  - "New code" (signed-in sender, until the Gift is saved to an account) replaces the code and ends every device session.
 *  - Saving the Gift to an account (claim) needs a valid code session and ends the device sessions: from then on ownership decides.
 *  - Guest access ends when the Gift is fully redeemed, expired, refunded, cancelled, blocked or on hold (isVoucherUsable).
 *  - Gifts shared before this release have no code row and open with the link as before; the sender can turn the code on with New code.
 *
 * Tolerates migration 266 not being applied yet: no code is issued and every Gift opens as before.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { checkRateLimit, recordFailure, recordSuccess } from './rateLimit.service.js';
import { getVoucherSource, isVoucherUsable } from './lg.voucher.service.js';
import { logAuditEvent } from './audit.service.js';
import { ACTOR_TYPE, AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';

export const RECEIPT_CODE_LENGTH = 6;
export const RECEIPT_SESSION_DAYS = 30;
export const RECEIPT_CODE_MAX_FAILED = 20; // wrong entries of one code before only a New code helps
export const RECEIPT_ACCESS_HEADER = 'x-gift-access';
// Five wrong tries, then 15 minutes (rateLimit.service: the fifth failure starts the wait; every further one keeps it at 15 minutes).
const GIFT_COOLDOWN = { freeAttempts: 4, baseCooldownSeconds: 15 * 60, maxCooldownSeconds: 15 * 60 };
// Per source: many Gifts tried from one address (a cumulative brake on guessing across links).
const IP_COOLDOWN = { freeAttempts: 19, baseCooldownSeconds: 15 * 60, maxCooldownSeconds: 15 * 60 };
const RETRY_ISSUE_WINDOW_MS = 48 * 60 * 60 * 1000; // a repeated payment notification finishes a code the first run left out, never later
const ALIVE = [GIFT_INSTANCE_STATUS.ACTIVE, GIFT_INSTANCE_STATUS.DELIVERED, GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED, GIFT_INSTANCE_STATUS.DELIVERY_FAILED];

export const RECEIPT_ACCESS = { OPEN: 'open', CODE_REQUIRED: 'receipt_code', OWNER_ONLY: 'owner_only' };

const gone = (error) => !!error && (['42P01', 'PGRST205', 'PGRST200'].includes(error.code) || /gift_receipt_(codes|sessions)/.test(error.message ?? ''));
const serviceError = (status, code, extra = {}) => Object.assign(new Error(code), { status, code, ...extra });

// ─── keys ────────────────────────────────────────────────────────────────────

let keyCache = null;
/** HMAC + AES keys derived from GIFT_RECEIPT_CODE_SECRET (falls back to JWT_SECRET). null = no secret: the feature stays off. */
function keys() {
  const secret = process.env.GIFT_RECEIPT_CODE_SECRET || process.env.JWT_SECRET;
  if (!secret) return null;
  if (keyCache?.secret === secret) return keyCache;
  const derive = (info) => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('localgifts-receipt-code'), Buffer.from(info), 32));
  keyCache = { secret, mac: derive('verify'), enc: derive('encrypt') };
  return keyCache;
}

export function hashReceiptCode(instanceId, version, code) {
  return crypto.createHmac('sha256', keys().mac).update(`${instanceId}:${version}:${code}`).digest('hex');
}

function encryptCode(code) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keys().enc, iv);
  const ct = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.');
}

function decryptCode(stored) {
  try {
    const [iv, tag, ct] = String(stored ?? '').split('.').map((p) => Buffer.from(p, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', keys().enc, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    return null; // the server secret changed: the sender makes a New code
  }
}

const tokenHash = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');
export const generateReceiptCode = () => String(crypto.randomInt(0, 10 ** RECEIPT_CODE_LENGTH)).padStart(RECEIPT_CODE_LENGTH, '0');
/** Digits only (spaces, dashes and other separators from a paste are ignored). null when it is not six digits. */
export function normalizeReceiptCode(input) {
  const digits = String(input ?? '').replace(/[\s\-.·]/g, '');
  return new RegExp(`^\\d{${RECEIPT_CODE_LENGTH}}$`).test(digits) ? digits : null;
}

// ─── availability + rows ─────────────────────────────────────────────────────

let available = { value: null, at: 0 };
/** Migration 266 applied and a secret configured. A missing table is re-checked every 5 minutes (the owner applies migrations live). */
export async function receiptCodesAvailable() {
  if (!keys()) return false;
  if (available.value === true || (available.value === false && Date.now() - available.at < 5 * 60 * 1000)) return available.value;
  const { error } = await supabaseAdmin.from('gift_receipt_codes').select('gift_instance_id').limit(1);
  if (error && !gone(error)) throw error;
  available = { value: !error, at: Date.now() };
  return available.value;
}
/** Test hook: forget the cached availability. */
export function resetReceiptCodeAvailability() { available = { value: null, at: 0 }; keyCache = null; }

export async function getReceiptCodeRow(instanceId) {
  if (!instanceId || !(await receiptCodesAvailable())) return null;
  const { data, error } = await supabaseAdmin.from('gift_receipt_codes').select('*').eq('gift_instance_id', instanceId).maybeSingle();
  if (gone(error)) return null;
  if (error) throw error;
  return data;
}

const isSharedGift = (instance) => instance?.is_gift === true && instance?.delivery_mode === 'share';

/** Whether this Gift's link needs the Receipt code (a shared Gift with a code row). */
export async function isReceiptProtected(instance) {
  if (!isSharedGift(instance)) return false;
  return !!(await getReceiptCodeRow(instance.id));
}

// ─── issue / renew ───────────────────────────────────────────────────────────

/**
 * Issues the code of a just-paid shared Gift. Idempotent: a second call returns the code already issued (a repeated payment notification
 * never makes a second, different code). Returns null when the Gift is not shared or the feature is off. Never throws to the caller's
 * purchase: the caller treats a failure as "no code" (the sender can still make one with New code).
 */
export async function issueReceiptCodeForPaidGift(instance) {
  if (!isSharedGift(instance) || !(await receiptCodesAvailable())) return null;
  const existing = await getReceiptCodeRow(instance.id);
  if (existing) return { code: decryptCode(existing.code_cipher), version: existing.version };
  const code = generateReceiptCode();
  const { error } = await supabaseAdmin.from('gift_receipt_codes').insert({
    gift_instance_id: instance.id, code_hash: hashReceiptCode(instance.id, 1, code), code_cipher: encryptCode(code), version: 1, issued_by: 'payment',
  });
  if (error?.code === '23505') {
    const raced = await getReceiptCodeRow(instance.id);
    return raced ? { code: decryptCode(raced.code_cipher), version: raced.version } : null;
  }
  if (gone(error)) return null;
  if (error) throw error;
  return { code, version: 1 };
}

/**
 * A repeated payment notification for a Gift whose first run crashed between creating the Gift and its code: finishes the code, but only
 * for a fresh, unopened, unsaved Gift (an older shared Gift without a code keeps opening with its link).
 */
export async function ensureReceiptCodeOnRetry(instance) {
  if (!isSharedGift(instance)) return null;
  const created = instance.created_at ? new Date(instance.created_at).getTime() : 0;
  if (!created || Date.now() - created > RETRY_ISSUE_WINDOW_MS || instance.revealed_at || instance.recipient_profile_id) return null;
  return issueReceiptCodeForPaidGift(instance);
}

/** Ends every device session of a Gift (New code, or the Gift was saved to an account). */
export async function revokeReceiptSessions(instanceId) {
  if (!(await receiptCodesAvailable())) return;
  const { error } = await supabaseAdmin.from('gift_receipt_sessions').update({ revoked_at: new Date().toISOString() }).eq('gift_instance_id', instanceId).is('revoked_at', null);
  if (error && !gone(error)) throw error;
}

const SENDER_FIELDS = 'id, is_gift, delivery_mode, status, recipient_profile_id, buyer_profile_id, location_id, revealed_at, expires_at, location:locations(partner_id)';

/**
 * "New code" (POST /api/lg/me/given/:instanceId/receipt-code): the signed-in sender replaces the code. The old code and every device
 * session stop working; the link, balance and validity never change. Also turns the code on for a shared Gift from before the release.
 * Refused once the Gift is saved to an account, and when the Gift can no longer be used.
 */
export async function renewReceiptCode(instanceId, customerId) {
  if (!(await receiptCodesAvailable())) throw serviceError(503, 'receipt_code_unavailable');
  const { data: gift, error } = await supabaseAdmin.from('gift_instances').select(SENDER_FIELDS)
    .eq('id', instanceId).eq('buyer_profile_id', customerId).eq('is_gift', true).maybeSingle();
  if (error) throw error;
  if (!gift) throw serviceError(404, 'not_found');
  if (gift.delivery_mode !== 'share') throw serviceError(409, 'not_shared');
  if (gift.recipient_profile_id) throw serviceError(409, 'already_saved');
  if (!ALIVE.includes(gift.status) || !isVoucherUsable(await getVoucherSource(gift.id))) throw serviceError(409, 'gift_unavailable');

  const current = await getReceiptCodeRow(gift.id);
  const version = (current?.version ?? 0) + 1;
  const code = generateReceiptCode();
  const now = new Date().toISOString();
  const fields = { code_hash: hashReceiptCode(gift.id, version, code), code_cipher: encryptCode(code), version, issued_at: now, issued_by: 'sender', verified_at: null, failed_attempts: 0, locked_at: null, updated_at: now };
  const write = current
    ? supabaseAdmin.from('gift_receipt_codes').update(fields).eq('gift_instance_id', gift.id).eq('version', current.version).select('version').maybeSingle()
    : supabaseAdmin.from('gift_receipt_codes').insert({ gift_instance_id: gift.id, ...fields }).select('version').maybeSingle();
  const { data: written, error: writeErr } = await write;
  if (writeErr?.code === '23505' || (!writeErr && !written)) throw serviceError(409, 'renew_conflict'); // a second New code at the same moment
  if (writeErr) throw writeErr;
  await revokeReceiptSessions(gift.id);
  await recordSuccess(`receipt_code:${gift.id}`).catch(() => {}); // the new code starts without a wait
  if (gift.location?.partner_id) {
    logAuditEvent({
      partnerId: gift.location.partner_id, entityType: ENTITY_TYPE.GIFT_INSTANCE, entityId: gift.id, action: AUDIT_ACTION.RECEIPT_CODE_RENEWED,
      actorType: ACTOR_TYPE.SYSTEM, metadata: { version, requested_by: 'sender', first_code: !current },
    }).catch(() => {});
  }
  return { code, version, state: 'active' };
}

/**
 * What the sender sees (thank-you page, Given detail): the code while it is waiting to be used, never after the Gift was opened with it
 * or saved. state: active | opened | locked | saved | none (no code: a Gift from before the release) | unavailable (cannot be used).
 * null when the Gift is not shared or the feature is off.
 */
export async function receiptCodeForSender(instance) {
  if (!isSharedGift(instance) || !(await receiptCodesAvailable())) return null;
  const row = await getReceiptCodeRow(instance.id);
  if (instance.recipient_profile_id) return { state: 'saved', code: null, can_renew: false };
  const usable = ALIVE.includes(instance.status) && isVoucherUsable(await getVoucherSource(instance.id));
  if (!usable) return { state: 'unavailable', code: null, can_renew: false };
  if (!row) return { state: 'none', code: null, can_renew: true };
  if (row.locked_at) return { state: 'locked', code: null, can_renew: true };
  if (row.verified_at) return { state: 'opened', code: null, can_renew: true, verified_at: row.verified_at };
  return { state: 'active', code: decryptCode(row.code_cipher), can_renew: true, issued_at: row.issued_at };
}

// ─── recipient: verify + sessions ────────────────────────────────────────────

const LINK_FIELDS = 'id, is_gift, delivery_mode, status, recipient_profile_id, buyer_profile_id, recipient_email, expires_at, location_id, location:locations(partner_id)';

async function findValidSession(instanceId, version, rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length > 200) return null;
  const { data, error } = await supabaseAdmin.from('gift_receipt_sessions').select('id, gift_instance_id, code_version, expires_at, revoked_at')
    .eq('token_hash', tokenHash(rawToken)).maybeSingle();
  if (gone(error)) return null;
  if (error) throw error;
  if (!data || data.gift_instance_id !== instanceId || data.code_version !== version || data.revoked_at) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;
  return data;
}

/**
 * POST /api/lg/reveal/:secure_token/receipt-code { code }. Outcomes (thrown as { status, code }):
 *   400 invalid_format · 404 not_found (also: no code needed) · 409 already_saved · 410 gift_unavailable · 423 code_locked ·
 *   429 too_many_attempts (retry_after_seconds) · 401 invalid_code
 * Success: { access_token, expires_at } for this browser/device.
 */
export async function verifyReceiptCode({ secureToken, code, ip }) {
  if (!(await receiptCodesAvailable())) throw serviceError(404, 'not_found');
  const { data: gift, error } = await supabaseAdmin.from('gift_instances').select(LINK_FIELDS).eq('secure_token', secureToken).maybeSingle();
  if (error) throw error;
  const row = gift && isSharedGift(gift) ? await getReceiptCodeRow(gift.id) : null;
  if (!gift || !row) throw serviceError(404, 'not_found');
  if (gift.recipient_profile_id) throw serviceError(409, 'already_saved');
  if (!ALIVE.includes(gift.status) || !isVoucherUsable(await getVoucherSource(gift.id))) throw serviceError(410, 'gift_unavailable');

  const giftScope = `receipt_code:${gift.id}`;
  const ipScope = ip ? `receipt_code_ip:${ip}` : null;
  const [giftLock, ipLock] = await Promise.all([checkRateLimit(giftScope), ipScope ? checkRateLimit(ipScope) : { locked: false, retryAfterSeconds: 0 }]);
  if (giftLock.locked || ipLock.locked) {
    throw serviceError(429, 'too_many_attempts', { retryAfterSeconds: Math.max(giftLock.retryAfterSeconds, ipLock.retryAfterSeconds) });
  }
  if (row.locked_at) throw serviceError(423, 'code_locked');

  const typed = normalizeReceiptCode(code);
  if (!typed) throw serviceError(400, 'invalid_format');

  const expected = Buffer.from(row.code_hash, 'hex');
  const given = Buffer.from(hashReceiptCode(gift.id, row.version, typed), 'hex');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    const [giftFail] = await Promise.all([recordFailure(giftScope, GIFT_COOLDOWN), ipScope ? recordFailure(ipScope, IP_COOLDOWN) : null]);
    const failed = (row.failed_attempts ?? 0) + 1;
    const lockNow = failed >= RECEIPT_CODE_MAX_FAILED;
    await supabaseAdmin.from('gift_receipt_codes').update({ failed_attempts: failed, ...(lockNow ? { locked_at: new Date().toISOString() } : {}), updated_at: new Date().toISOString() })
      .eq('gift_instance_id', gift.id).eq('version', row.version);
    if (lockNow) {
      if (gift.location?.partner_id) {
        logAuditEvent({ partnerId: gift.location.partner_id, entityType: ENTITY_TYPE.GIFT_INSTANCE, entityId: gift.id, action: AUDIT_ACTION.RECEIPT_CODE_LOCKED, actorType: ACTOR_TYPE.SYSTEM, metadata: { version: row.version, failed_attempts: failed } }).catch(() => {});
      }
      throw serviceError(423, 'code_locked');
    }
    if (giftFail.retryAfterSeconds > 0) throw serviceError(429, 'too_many_attempts', { retryAfterSeconds: giftFail.retryAfterSeconds });
    throw serviceError(401, 'invalid_code', { attemptsLeft: Math.max(0, GIFT_COOLDOWN.freeAttempts + 1 - giftFail.failedCount) });
  }

  await Promise.all([recordSuccess(giftScope), ipScope ? recordSuccess(ipScope) : null]);
  const now = new Date();
  const cap = gift.expires_at ? new Date(gift.expires_at).getTime() : Infinity;
  const expiresAt = new Date(Math.min(now.getTime() + RECEIPT_SESSION_DAYS * 24 * 60 * 60 * 1000, cap));
  if (expiresAt.getTime() <= now.getTime()) throw serviceError(410, 'gift_unavailable');
  const raw = crypto.randomBytes(32).toString('base64url');
  const { error: sessionErr } = await supabaseAdmin.from('gift_receipt_sessions').insert({
    gift_instance_id: gift.id, code_version: row.version, token_hash: tokenHash(raw), created_at: now.toISOString(), expires_at: expiresAt.toISOString(),
  });
  if (sessionErr) throw sessionErr;
  if (!row.verified_at) {
    await supabaseAdmin.from('gift_receipt_codes').update({ verified_at: now.toISOString(), updated_at: now.toISOString() })
      .eq('gift_instance_id', gift.id).eq('version', row.version).is('verified_at', null);
  }
  return { access_token: raw, expires_at: expiresAt.toISOString() };
}

const sameEmail = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
/** The sender of a gift, opening its link in their own signed-in session (sees their Gift's story, never the QR / code: Review #21). */
export function viewerIsGiftSender(instance, viewer) {
  return !!viewer && instance.is_gift === true && instance.buyer_profile_id === viewer.id
    && instance.recipient_profile_id !== viewer.id && !sameEmail(instance.recipient_email, viewer.email);
}

/**
 * The one access rule for everything reached with a Gift link (teaser, reveal, voucher download, redemption status, delivery, claim):
 *  1. A gift saved to an account: only that account (and the sender's own code-free view) gets anything; others -> owner_only.
 *  2. A shared Gift with a Receipt code: a valid device session for the current code, and the Gift still usable for a guest
 *     (an ended Gift keeps its read-only status screen). Otherwise -> receipt_code.
 *  3. Everything else (email, scheduled, Self Receive, shared before the release): open, as before.
 * `instance` needs LINK_FIELDS. `accessToken` = the X-Gift-Access header.
 * @returns {Promise<{ access: 'open'|'receipt_code'|'owner_only', protectedByCode: boolean, session?: object }>}
 */
export async function giftLinkAccess(instance, { viewer = null, accessToken = null } = {}) {
  const open = (extra = {}) => ({ access: RECEIPT_ACCESS.OPEN, protectedByCode: false, ...extra });
  if (!instance) return open();
  if (instance.is_gift === true && instance.recipient_profile_id) {
    if (viewer?.id === instance.recipient_profile_id || viewerIsGiftSender(instance, viewer)) return open();
    return { access: RECEIPT_ACCESS.OWNER_ONLY, protectedByCode: false };
  }
  if (!isSharedGift(instance)) return open();
  const row = await getReceiptCodeRow(instance.id);
  if (!row) return open();
  if (viewerIsGiftSender(instance, viewer)) return open({ protectedByCode: true });
  const session = await findValidSession(instance.id, row.version, accessToken);
  if (!session) return { access: RECEIPT_ACCESS.CODE_REQUIRED, protectedByCode: true };
  // Guest access ends once the Gift can no longer be used; an ended Gift (used / expired / refunded) still shows its read-only screen.
  if (ALIVE.includes(instance.status) && !isVoucherUsable(await getVoucherSource(instance.id))) return { access: RECEIPT_ACCESS.CODE_REQUIRED, protectedByCode: true };
  supabaseAdmin.from('gift_receipt_sessions').update({ last_used_at: new Date().toISOString() }).eq('id', session.id).then(() => {}, () => {});
  return { access: RECEIPT_ACCESS.OPEN, protectedByCode: true, session };
}

/** Loads the link fields for a secure token (null when unknown). */
export async function loadLinkInstance(secureToken) {
  const { data, error } = await supabaseAdmin.from('gift_instances').select(LINK_FIELDS).eq('secure_token', secureToken).maybeSingle();
  if (error) throw error;
  return data;
}

export const accessTokenFrom = (req) => {
  const v = req?.headers?.[RECEIPT_ACCESS_HEADER];
  return typeof v === 'string' && v ? v : null;
};
