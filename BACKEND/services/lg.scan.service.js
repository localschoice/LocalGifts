/**
 * services/lg.scan.service.js
 *
 * Data layer for Localgifts staff redemption — Scan → Check → Redeem → Done
 * (brief §7). Every redemption attempt is logged to gift_redemptions,
 * success or rejection, same audit-everything discipline as scan_logs for
 * passes.
 *
 * No staff login — the location's unguessable `locations.scan_token`
 * resolves the redeeming location, same unauthenticated pattern as the
 * existing deals scan/use-benefit flow (routes/scan.js). Staff does not
 * need a large separate dashboard (brief §7/§8).
 */

import { AVAILABILITY, adminAvailability } from '../lib/availability.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS, GIFT_INSTANCE_TERMINAL_STATUSES, REDEMPTION_REJECT_REASON } from '../constants/localgifts.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { sendLgGiftRedeemedEmail, sendLgGiftBalanceEmail } from '../lib/email.js';
import { queueReviewInvite, resolveGiftHolderEmail } from './lg.review.service.js';
import { getLocationByScanToken } from './validate.service.js';
import { logAuditEvent } from './audit.service.js';
import { ACTOR_TYPE, AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { shouldNotify, resolveRecipient } from './business.notificationPreferences.service.js';
import { NOTIFICATION_EVENT } from '../constants/lgNotifications.js';
import { checkRateLimit, recordFailure, recordSuccess } from './rateLimit.service.js';
import { isRedemptionTokenShape, normalizeGiftCode } from '../constants/voucher.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';
import { isReceiptProtected } from './lg.giftReceiptCode.service.js';

/**
 * Resolves a location's scan_token to { id } for redemption. Returns null
 * for an unknown token — callers surface that as "Invalid scan link", same
 * as the existing deals scan flow.
 */
export async function resolveScanLocation(scan_token) {
  return getLocationByScanToken(scan_token);
}

const INSTANCE_FIELDS = `
  id,
  gift_id_public,
  gift_code,
  refund_lock,
  terms_snapshot,
  type,
  location_id,
  status,
  expires_at,
  value_cents,
  balance_cents,
  buyer_profile_id,
  buyer_email,
  buyer_name,
  is_gift,
  delivery_mode,
  recipient_email,
  recipient_name,
  recipient_profile_id,
  payment:payments!gift_instances_payment_id_fkey(locale),
  gift:gifts(title_nl, title_en, offer_conditions_nl, offer_conditions_en, availability_state),
  location:locations(name, partner_id, availability_state)
`;

/**
 * Computes the live redemption-eligibility status. Never trusts stored
 * 'expired' — expiry is always computed against expires_at, same pattern as
 * passes' computeLiveStatus. Terminal statuses (refunded/cancelled/redeemed)
 * are trusted as-is.
 *
 * Pre-launch 50-point check #16 fix — real, confirmed bug: a SCHEDULED
 * instance (delivery_mode='scheduled', not yet delivered) is neither
 * terminal nor has an `expires_at` set yet (that clock only starts once
 * actually delivered — see lg.webhook.service.js:insertGiftInstance), so
 * this used to fall straight through to 'redeemable' — a gift scheduled
 * days in the future could be, and was (confirmed live), successfully
 * redeemed at a business's counter before ever reaching its recipient.
 * Checked before the expiry check, since an undelivered instance has no
 * meaningful `expires_at` to check against yet.
 *
 * Voucher 1.0: a refund lock blocks redemption from the moment a refund starts, and stays until it completes or Admin releases it.
 *
 * @returns {'redeemable'|'expired'|'not_yet_delivered'|'terminal'|'not_redeemable'|'refund_locked'}
 */
function computeLiveEligibility(instance) {
  if (GIFT_INSTANCE_TERMINAL_STATUSES.includes(instance.status)) {
    return instance.status === GIFT_INSTANCE_STATUS.EXPIRED ? 'expired' : 'terminal';
  }
  if (instance.refund_lock) return 'refund_locked';
  if (instance.status === GIFT_INSTANCE_STATUS.SCHEDULED) return 'not_yet_delivered';
  if (instance.expires_at && new Date(instance.expires_at) < new Date()) return 'expired';
  // Review #10 - only an Admin-set NOT_REDEEMABLE blocks redemption. A Gift that
  // is paused, archived, no longer sold or whose business stopped selling
  // (STOPPED_FOR_SALE) stays fully redeemable for everyone who already bought it.
  if (adminAvailability({ gift: instance.gift, location: instance.location }) === AVAILABILITY.NOT_REDEEMABLE) return 'not_redeemable';
  return 'redeemable';
}

/**
 * Voucher 1.0: what opens a Gift at the counter. The opaque QR token, or the private Gift-code as typed (case, spaces and hyphens are
 * ignored). gift_id_public is the public Gift-ID and redeems nothing, except on a Gift issued before these credentials existed
 * (gift_code IS NULL): those keep working as they were printed. That old value stays an exact match, it is case-sensitive base64url.
 */
async function findInstanceByCredential(credential) {
  const input = String(credential ?? '').trim();
  if (!input) return null;
  const lookup = async (column, value) => {
    let query = supabaseAdmin.from('gift_instances').select(INSTANCE_FIELDS).eq(column, value);
    if (column === 'gift_id_public') query = query.is('gift_code', null);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data;
  };

  // #70: the recipient's Gift link (`/gifts/reveal/<secure_token>`) also identifies the Gift. Whoever holds that link already sees its
  // QR and code, so accepting it at the staff check grants nothing new; it lets staff who were handed the link check the Gift directly.
  // Gift security (7 Dec 2026): not for a shared Gift with a Receipt code, nor for a gift saved to an account. There the link alone no longer
  // opens the Gift, so it must not redeem it either: staff scan the QR (or type the Gift code) the holder shows on their phone.
  if (/^[0-9a-f]{64}$/.test(input)) {
    const byLink = await lookup('secure_token', input);
    if (byLink && !(byLink.is_gift && byLink.recipient_profile_id) && !(await isReceiptProtected(byLink))) return byLink;
    if (byLink) return null;
  }
  const code = normalizeGiftCode(input);
  return (isRedemptionTokenShape(input) ? await lookup('redemption_token', input) : null)
    ?? (code ? await lookup('gift_code', code) : null)
    ?? lookup('gift_id_public', input);
}

/**
 * GET-equivalent "Check" step — looks up a gift by its credential (from the
 * staff-scanned QR or typed code) without redeeming anything. Returns null if unknown.
 */
export async function getGiftInstanceForScan(credential) {
  const data = await findInstanceByCredential(credential);
  if (!data) return null;

  return { ...data, live_eligibility: computeLiveEligibility(data) };
}

/**
 * The staff Check response, shared by both entry points. A Gift from another business shows nothing but that fact: no recipient, buyer,
 * balance or Gift-ID (spec section 7, business separation). Title and conditions come from the purchased terms where they exist.
 */
export function toPublicScanInstance(instance, location) {
  if (instance.location_id !== location.id) {
    return { redeemable_here: false, location_name: location.name ?? null, type: instance.type, live_eligibility: 'wrong_location' };
  }
  const purchased = instance.terms_snapshot?.gift;
  return {
    gift_id_public: instance.gift_id_public,
    type: instance.type,
    status: instance.status,
    live_eligibility: instance.live_eligibility,
    value_cents: instance.value_cents,
    balance_cents: instance.balance_cents,
    expires_at: instance.expires_at,
    recipient_name: instance.recipient_name,
    buyer_name: instance.buyer_name,
    gift_title: purchased?.title_nl ?? purchased?.title_en ?? instance.gift?.title_nl ?? instance.gift?.title_en,
    offer_conditions: instance.type === 'offer'
      ? (purchased ? (purchased.conditions_nl ?? purchased.conditions_en ?? null) : (instance.gift?.offer_conditions_nl ?? instance.gift?.offer_conditions_en ?? null))
      : undefined,
    location_name: location.name ?? null,
    redeemable_here: true,
  };
}

/** A failed lookup that starts a cooldown is what an attack looks like, so that one moment is audited (spec section 7: audit failures). */
async function recordCodeFailure(scope, locationId) {
  const result = await recordFailure(scope);
  if (result.retryAfterSeconds > 0) {
    const { data: location } = await supabaseAdmin.from('locations').select('partner_id').eq('id', locationId).maybeSingle();
    if (location?.partner_id) {
      logAuditEvent({
        partnerId: location.partner_id,
        entityType: ENTITY_TYPE.LOCATION,
        entityId: locationId,
        action: AUDIT_ACTION.GIFT_CODE_LOCKOUT,
        actorId: null,
        actorType: ACTOR_TYPE.SYSTEM,
        metadata: { scope: scope.split(':')[0], failed_count: result.failedCount, retry_after_seconds: result.retryAfterSeconds },
      }).catch((err) => console.error('[lg.scan.service] lockout audit failed (non-fatal):', err.message));
    }
  }
  return result;
}

/** Rate-limit bucket per caller IP, on top of the per-location one, for the public Check route (the scan_token alone gates it). */
export async function checkScanIpRateLimit(ip) {
  return checkRateLimit(`gift_code_ip:${ip}`);
}

export async function recordScanIpOutcome(ip, found) {
  const scope = `gift_code_ip:${ip}`;
  return found ? recordSuccess(scope) : recordFailure(scope);
}

/** POST redeem counts as guessing too: the Check step is optional for a caller writing straight to the API. */
export async function recordRedeemLookupFailure(locationId) {
  return recordCodeFailure(`gift_code:${locationId}`, locationId);
}

/**
 * Rate-limited "Check" step (Phase 4, TASK 16 — closes docs/KNOWN_ISSUES.md
 * #6, spec rule 73: "Rate-limit manual code verification per business/
 * session and apply progressive cooldown without revealing whether a
 * near-match exists"). Wraps `getGiftInstanceForScan` — the ONE place this
 * logic lives, so both real entry points (the public
 * `controllers/lg.scan.controller.js:checkGift` and the business-
 * authenticated `controllers/business.lg.scan.controller.js:checkGift`)
 * call this instead of the bare lookup, and can never diverge.
 *
 * Scoped PER LOCATION (`gift_code:<locationId>`), mirroring
 * `services/redeemPin.service.js:verifyPin`'s own `redeem_pin:<locationId>`
 * scoping exactly — same `services/rateLimit.service.js`
 * counter/progressive-cooldown mechanism, same posture: a locked-out
 * caller gets back the identical generic response regardless of whether
 * the code they're guessing is close, wildly wrong, or this location has
 * never sold a gift at all — no near-miss/config signal leaks (rule 73).
 *
 * `recordFailure`/`recordSuccess` fire on lookup outcome (found the real
 * gift, or didn't) — NOT on whether that gift then turns out to be
 * redeemable/expired/already-used. A staff member correctly finding an
 * already-redeemed gift is not a "guessing attempt" the way an unknown
 * code is; the guessing concern this closes is "can an attacker discover
 * a valid code at all", which `live_eligibility`/`status` don't change.
 *
 * @param {string} gift_id_public
 * @param {string} locationId
 * @returns {Promise<
 *   | { outcome: 'rate_limited', retryAfterSeconds: number }
 *   | { outcome: 'not_found', retryAfterSeconds: number }
 *   | { outcome: 'found', instance: object }
 * >}
 */
export async function checkGiftCodeRateLimited(gift_id_public, locationId) {
  const scope = `gift_code:${locationId}`;

  const rateLimit = await checkRateLimit(scope);
  if (rateLimit.locked) {
    return { outcome: 'rate_limited', retryAfterSeconds: rateLimit.retryAfterSeconds };
  }

  const instance = await getGiftInstanceForScan(gift_id_public);
  if (!instance) {
    const { retryAfterSeconds } = await recordCodeFailure(scope, locationId);
    return { outcome: 'not_found', retryAfterSeconds };
  }

  await recordSuccess(scope);
  return { outcome: 'found', instance };
}

/**
 * Attempts to redeem a gift instance at `locationId`. Always logs a
 * gift_redemptions row, success or rejected. Returns
 * { result: 'success'|'rejected', reason?, instance }.
 *
 * @param {object} opts
 * @param {string} opts.gift_id_public
 * @param {number} [opts.amount_cents] - required for Value, ignored for Offer
 * @param {string} opts.locationId - resolved from the venue's scan_token
 * @param {string} [opts.device]
 * @param {object} [opts.actor] - Audit Logging (Phase 2, TASK 4). { partnerId, actorId, actorType } —
 *   only a SUCCESSFUL redemption is audited (rejected attempts already have
 *   their own full record in gift_redemptions.reject_reason — that's not
 *   what the spec's "redemption" action is asking for). The public,
 *   unauthenticated scan flow (routes/lg.scan.js, no login) has no business
 *   user to attribute this to — its caller passes
 *   `{ partnerId: location.partner_id, actorId: null, actorType: 'system' }`
 *   rather than omitting `actor` entirely, so redemptions still get an
 *   audit trail even with no logged-in staff member; see
 *   controllers/lg.scan.controller.js and constants/auditEvents.js's
 *   ACTOR_TYPE.SYSTEM doc comment for the reasoning.
 */
export async function redeemGiftInstance({ gift_id_public, amount_cents, expected_balance_cents, locationId, device, actor }) {
  const rateLimit = await checkRateLimit(`gift_code:${locationId}`);
  if (rateLimit.locked) return { result: 'rate_limited', retryAfterSeconds: rateLimit.retryAfterSeconds };

  let instance = await getGiftInstanceForScan(gift_id_public);
  if (!instance) return { result: 'not_found' };

  // Pre-launch QA point 25 fix — real race condition found: this used to be
  // a plain read-then-write (SELECT the instance, compute the new balance in
  // JS, then an unconditional `.eq('id', ...)` UPDATE). Two near-simultaneous
  // redemptions against the SAME instance could both read the same starting
  // balance, both pass their own in-memory "over balance?" check, and both
  // write — the second write silently clobbering the first's result instead
  // of compounding it, letting combined redeemed value exceed the purchased
  // balance. Fixed with an optimistic-concurrency retry loop: the UPDATE's
  // own WHERE re-asserts the exact `status`/`balance_cents` this attempt
  // validated against, so a concurrent writer that already changed the row
  // makes this UPDATE match zero rows (never overwrites) — detected via
  // `.select().maybeSingle()` returning null, at which point the instance is
  // re-read and every check (expiry/terminal/location/balance) re-run
  // against the now-current state, same as any fresh natural retry.
  const MAX_ATTEMPTS = 5;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const eligibility = computeLiveEligibility(instance);

    const reject = async (reason) => {
      await logRedemptionAttempt({
        gift_instance_id: instance.id,
        location_id: locationId,
        staff_partner_member_id: null,
        amount_cents: instance.type === 'value' ? (amount_cents ?? null) : null,
        balance_before_cents: instance.balance_cents,
        balance_after_cents: instance.balance_cents,
        result: 'rejected',
        reject_reason: reason,
        device,
      });
      return { result: 'rejected', reason, instance };
    };

    // First, so another business learns nothing about this Gift's state from the rejection reason.
    if (instance.location_id !== locationId) return reject(REDEMPTION_REJECT_REASON.WRONG_LOCATION);
    if (eligibility === 'refund_locked') return reject(REDEMPTION_REJECT_REASON.REFUND_LOCKED);
    if (eligibility === 'expired') return reject(REDEMPTION_REJECT_REASON.EXPIRED);
    if (eligibility === 'not_yet_delivered') return reject(REDEMPTION_REJECT_REASON.NOT_YET_DELIVERED);
    if (eligibility === 'not_redeemable') return reject(REDEMPTION_REJECT_REASON.NOT_REDEEMABLE);
    if (eligibility === 'terminal') {
      return reject(
        instance.status === GIFT_INSTANCE_STATUS.REDEEMED
          ? REDEMPTION_REJECT_REASON.ALREADY_REDEEMED
          : REDEMPTION_REJECT_REASON.INVALID_STATUS
      );
    }

    let newStatus;
    let balanceAfter = instance.balance_cents;

    if (instance.type === 'value') {
      // #11 duplicate protection: the staff app sends the balance its confirmation was based on. When another redemption changed it
      // meanwhile (a second device confirming the same Gift, a repeat that lost its idempotency key), this one is a duplicate of a
      // decision made on stale data: refuse it, never deduct. Checked again after a lost race below, which is exactly the concurrent case.
      // Optional, so the public scan route and older clients keep working; a following partial redemption sends the new balance.
      if (Number.isInteger(expected_balance_cents) && expected_balance_cents !== instance.balance_cents) {
        return reject(REDEMPTION_REJECT_REASON.BALANCE_CHANGED);
      }
      const amount = Number(amount_cents);
      if (!Number.isInteger(amount) || amount <= 0) return reject(REDEMPTION_REJECT_REASON.OVER_BALANCE);
      if (amount > (instance.balance_cents ?? 0)) return reject(REDEMPTION_REJECT_REASON.OVER_BALANCE);

      balanceAfter = instance.balance_cents - amount;
      newStatus = balanceAfter > 0 ? GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED : GIFT_INSTANCE_STATUS.REDEEMED;
    } else {
      // Offer — single-use, already checked not-terminal above so it can't
      // already be 'redeemed' here (that's a terminal status).
      newStatus = GIFT_INSTANCE_STATUS.REDEEMED;
    }

    const redeemedAmount = instance.type === 'value' ? Number(amount_cents) : (instance.price_paid_cents ?? instance.value_cents ?? 0);

    const committed = await commitRedemption({ instance, newStatus, balanceAfter, locationId, redeemedAmount, device });

    if (!committed) {
      // Lost the race to a concurrent redemption — re-read the now-current
      // row and re-validate every check from scratch against it, rather
      // than assuming anything about what changed.
      instance = await getGiftInstanceForScan(gift_id_public);
      if (!instance) return { result: 'not_found' };
      continue;
    }

    const updatedInstance = { ...instance, status: newStatus, balance_cents: balanceAfter };
    return finishSuccessfulRedemption({ instance, updatedInstance, newStatus, amount_cents, gift_id_public, locationId, actor });
  }

  // Exhausted retries under sustained contention (extremely unlikely in
  // practice — each iteration only loses if another redemption commits in
  // the same instant) — reject rather than risk a stale write.
  console.error(`[lg.scan.service] redeemGiftInstance: gave up after ${MAX_ATTEMPTS} contended attempts for ${gift_id_public}`);
  await logRedemptionAttempt({
    gift_instance_id: instance.id,
    location_id: locationId,
    staff_partner_member_id: null,
    amount_cents: instance.type === 'value' ? (amount_cents ?? null) : null,
    balance_before_cents: instance.balance_cents,
    balance_after_cents: instance.balance_cents,
    result: 'rejected',
    reject_reason: REDEMPTION_REJECT_REASON.INVALID_STATUS,
    device,
  });
  return { result: 'rejected', reason: REDEMPTION_REJECT_REASON.INVALID_STATUS, instance };
}

async function finishSuccessfulRedemption({ instance, updatedInstance, newStatus, amount_cents, gift_id_public, locationId, actor }) {
  const balanceAfter = updatedInstance.balance_cents;

  if (actor) {
    await logAuditEvent({
      partnerId: actor.partnerId,
      entityType: ENTITY_TYPE.GIFT_INSTANCE,
      entityId: instance.id,
      action: AUDIT_ACTION.GIFT_REDEEMED,
      actorId: actor.actorId,
      actorType: actor.actorType,
      metadata: { gift_id_public, location_id: locationId, amount_cents: instance.type === 'value' ? amount_cents : null, balance_after_cents: balanceAfter, resulting_status: newStatus },
    });
  }

  // Post-redemption side effects — fire-and-forget, never block the staff
  // response (brief §9: review is separate from redemption).
  if (newStatus === GIFT_INSTANCE_STATUS.REDEEMED) notifyRedeemed(updatedInstance);
  // Client answer 5 (30 Nov 2026): the review invitation follows the 1st successful redemption, partial or full, and the 3rd, 5th, ...
  // queueReviewInvite counts the successful redemptions itself and does nothing on the others.
  queueReviewInvite(updatedInstance);

  // Review #22/#39 - a PARTIAL redemption of a Value Gift tells the holder what was used and what is left.
  if (newStatus === GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED && instance.type === 'value' && amount_cents > 0) {
    notifyBalanceUpdate(updatedInstance, amount_cents);
  }

  // gift.redeemed merchant notification (Phase 3, TASK 8) — fired on EVERY
  // committed redemption, partial or full, not just the terminal 'redeemed'
  // status the redeemed email above gates on. This one is about the
  // MERCHANT's register seeing real activity, and a partial redemption is just as real a
  // "gift.redeemed" event at the counter as a full one (mirrors how
  // gift_redemptions itself logs every success regardless of resulting
  // status). Wired once here — both redemption entry points (public +
  // business-authenticated) already funnel through this one function.
  notifyMerchantOfRedemption(updatedInstance, instance.type === 'value' ? amount_cents : null); // an Offer has no monetary amount to report

  return { result: 'success', instance: updatedInstance };
}

function notifyBalanceUpdate(instance, usedCents) {
  resolveGiftHolderEmail(instance).then((to) => {
    if (!to) return null; // e.g. a shared Gift whose holder we do not know: never tell the buyer what the recipient spent
    return sendLgGiftBalanceEmail({
      to,
      instanceId: instance.id,
      usedCents,
      remainingCents: instance.balance_cents,
      locale: instance.payment?.locale,
    });
  })
    .then((r) => r && console.log('[lg.scan.service] balance update email sent:', r.messageId))
    .catch((err) => console.error('[lg.scan.service] balance update email failed (non-fatal):', err.message));
}

function notifyMerchantOfRedemption(instance, redeemedAmountCents) {
  const partnerId = instance.location?.partner_id ?? null;
  shouldNotify(partnerId, NOTIFICATION_EVENT.GIFT_REDEEMED).then(async (enabled) => {
    if (!enabled) return;
    const recipient = await resolveRecipient(partnerId);
    if (!recipient) return;
    const title = recipient.locale === 'en' ? instance.gift?.title_en : instance.gift?.title_nl;
    const result = await sendLgGiftRedeemedEmail({
      to: recipient.to,
      ownerName: recipient.ownerName,
      giftTitle: title ?? 'Localgift',
      redeemedAmountCents,
      locale: recipient.locale,
    });
    console.log('[lg.scan.service] gift.redeemed merchant email sent:', result.messageId);
  }).catch((err) => console.error('[lg.scan.service] gift.redeemed merchant email failed (non-fatal):', err.message));
}

/**
 * Commits one successful redemption: the guarded balance/status UPDATE and its gift_redemptions ledger row, in ONE transaction via
 * lg_commit_redemption() (migration 210). Returns false when the guard matched no row (a concurrent redemption or a refund lock won
 * the race) - nothing was written and the caller re-reads.
 *
 * Before migration 210 these were two separate calls and a failed ledger insert was only logged, so a Gift's balance could go down
 * with no ledger row for payouts to pay out. The fallback below keeps the old two-step write ONLY while the function does not exist
 * yet (deploy order safety), and now raises a critical alert when its ledger insert fails instead of a plain log line.
 */
async function commitRedemption({ instance, newStatus, balanceAfter, locationId, redeemedAmount, device }) {
  const { data, error } = await supabaseAdmin.rpc('lg_commit_redemption', {
    p_instance_id: instance.id,
    p_expected_status: instance.status,
    p_expected_balance: instance.type === 'value' ? instance.balance_cents : null,
    p_new_status: newStatus,
    p_new_balance: balanceAfter,
    p_location_id: locationId,
    p_amount_cents: redeemedAmount,
    p_device: device ?? null,
  });
  if (!error) return data === true;
  if (!isMissingFunction(error)) throw error;

  let updateQuery = supabaseAdmin
    .from('gift_instances')
    .update({ status: newStatus, balance_cents: balanceAfter })
    .eq('id', instance.id)
    .eq('status', instance.status)
    .is('refund_lock', null); // a refund that locked after the read above wins
  updateQuery = instance.type === 'value'
    ? updateQuery.eq('balance_cents', instance.balance_cents)
    : updateQuery.is('balance_cents', null);

  const { data: updated, error: updateErr } = await updateQuery.select('id').maybeSingle();
  if (updateErr) throw updateErr;
  if (!updated) return false;

  const row = {
    gift_instance_id: instance.id,
    location_id: locationId,
    staff_partner_member_id: null,
    amount_cents: redeemedAmount,
    balance_before_cents: instance.balance_cents,
    balance_after_cents: balanceAfter,
    result: 'success',
    reject_reason: null,
    device,
  };
  const { error: insertErr } = await supabaseAdmin.from('gift_redemptions').insert(row);
  if (insertErr) {
    captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Redemption committed but ledger row missing - payout at risk', {
      gift_instance_id: instance.id,
      location_id: locationId,
      amount_cents: redeemedAmount,
      error: insertErr.message,
    });
  }
  return true;
}

function isMissingFunction(error) {
  return error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(error?.message ?? '');
}

async function logRedemptionAttempt(row) {
  let { error } = await supabaseAdmin.from('gift_redemptions').insert(row);
  // 'balance_changed' needs migration 262 (reject_reason check). Until it is applied, keep the audit row under 'invalid_status'.
  if (error && error.code === '23514' && row.reject_reason === REDEMPTION_REJECT_REASON.BALANCE_CHANGED) {
    ({ error } = await supabaseAdmin.from('gift_redemptions').insert({ ...row, reject_reason: REDEMPTION_REJECT_REASON.INVALID_STATUS }));
  }
  if (error) console.error('[lg.scan.service] logRedemptionAttempt error:', error.message);
}

/**
 * In-app notification for a logged-in buyer once their gift is fully
 * redeemed. Guest buyers get nothing here (no email spam for a routine,
 * successful event) — matches the "notify account holders only" pattern
 * used for delivery failures.
 */
function notifyRedeemed(instance) {
  if (!instance.buyer_profile_id) return;
  createActivity({
    customerId: instance.buyer_profile_id,
    type: ACTIVITY_TYPE.LG_GIFT_REDEEMED,
    title: 'Gift redeemed',
    description: instance.gift?.title_nl ?? 'Localgift',
    metadata: { gift_id_public: instance.gift_id_public },
  }).catch((err) => console.error('[lg.scan.service] notifyRedeemed error (silent):', err.message));
}

/**
 * Recent redemptions at a location (brief §7 — staff must be able to check
 * what happened, including rejected attempts).
 */
export async function listRecentRedemptions(locationId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await supabaseAdmin
    .from('gift_redemptions')
    .select(`
      id,
      amount_cents,
      balance_before_cents,
      balance_after_cents,
      result,
      reject_reason,
      redeemed_at,
      gift_instance:gift_instances(location_id, gift_id_public, type, recipient_name, buyer_name, gift:gifts(title_nl, title_en))
    `, { count: 'exact' })
    .eq('location_id', locationId)
    .order('redeemed_at', { ascending: false })
    .range(from, to);

  if (error) throw error;
  // A rejected attempt with another business's Gift is logged here too; its details stay with that business.
  const redemptions = (data ?? []).map((r) => {
    if (r.gift_instance?.location_id === locationId) {
      const { location_id: _ownLocation, ...giftInstance } = r.gift_instance;
      return { ...r, gift_instance: giftInstance };
    }
    return { ...r, balance_before_cents: null, balance_after_cents: null, gift_instance: null };
  });
  return { redemptions, page, limit, total: count ?? 0 };
}
