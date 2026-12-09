/**
 * services/lg.webhook.service.js
 *
 * Localgifts-only database operations for the Mollie webhook handler.
 * Extracted out of services/webhook.service.js (Phase 1 decoupling —
 * see BACKEND/LG_BACKEND_ASSESSMENT.md) so LG's payment-completion path has
 * no import-time dependency on LC pass/subscription/referral logic.
 *
 * Exports:
 *   computeGiftExpiry()             — the Gift's expiry: at least 24 months from a delivery moment, end of that day in Amsterdam
 *   insertGiftInstance()            — create the gift_instances row on 'paid'
 *   updateGiftPaymentPaid()         — mark an LG payment paid + link the instance
 *   markGiftInstanceDeliveryFailed()— record a delivery failure (gift itself stays valid)
 *   findGiftBuyerProfileId()        — resolve a buyer's profiles.id by email, if registered
 *   notifyGiftPaymentNotPaid()      — activity-feed entry for a failed/canceled/expired LG payment
 */

import { paymentAccountOf } from './connectPaidGifts.service.js';
import crypto from 'crypto';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { GIFT_INSTANCE_STATUS, LG_DEFAULT_TIMEZONE, MIN_GIFT_VALIDITY_DAYS } from '../constants/localgifts.js';
import { resolveVoucherTheme } from '../constants/voucher.js';
import { buildTermsSnapshot, generateGiftCode, generatePublicGiftId, generateRedemptionToken } from './lg.voucher.service.js';
import { resolveGiftChargeAmountCents } from './lg.checkout.service.js';
import { attachStoryToInstance } from './wrapped.story.service.js';
import { attachDeliveryEntitlement } from './lg.homeDelivery.service.js';
import { copyCardToInstance } from './lg.cardCopy.service.js';
import { attachPurchaseFlowToInstance, getIntentPersonalisationMode } from './lg.purchaseFlow.service.js';
import { attachCardTypeToInstance, selfInvitationActive } from './lg.giftInvitation.service.js';
import { attachOccasionSnapshot } from './lg.revealOccasion.service.js';
import { sendLgDeliveryFailedEmail } from '../lib/email.js';
import { shouldNotify, resolveRecipient } from './business.notificationPreferences.service.js';
import { NOTIFICATION_EVENT } from '../constants/lgNotifications.js';

/**
 * Looks up the profiles.id for a given email, if a registered account exists.
 * Returns null for guest checkouts with no matching account — callers should
 * treat that as "nothing to notify" rather than an error.
 *
 * Deliberately duplicated from webhook.service.js's private helper of the
 * same shape rather than imported — keeps this file free of any dependency
 * on the LC-heavy webhook.service.js. It's a two-line lookup, same pattern
 * several other services in this codebase already repeat locally.
 */
async function findCustomerIdByEmail(email) {
  const { data } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle();

  return data?.id ?? null;
}

/**
 * Computes expires_at for a gift_instances row. deliveryAt is when the validity clock starts: "now" for immediate delivery, the
 * scheduled time for scheduled delivery. Never null and never shorter than MIN_GIFT_VALIDITY_DAYS (client decision: at least 24 months
 * for both types, no shorter business setting), so `gifts.validity_days` can only lengthen it. `gifts.end_date` closes the sale of a
 * Gift, it does not shorten one already sold. The card says "valid through <date>", so the instant is the end of that day in Amsterdam.
 */
export function computeGiftExpiry(gift, deliveryAt) {
  const days = Math.max(gift?.validity_days ?? 0, MIN_GIFT_VALIDITY_DAYS);
  const lastMoment = new Date(new Date(deliveryAt).getTime() + days * 24 * 60 * 60 * 1000);
  const lastDay = formatInTimeZone(lastMoment, LG_DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  return fromZonedTime(`${lastDay}T23:59:59.999`, LG_DEFAULT_TIMEZONE);
}

const INSTANCE_RETURN_FIELDS = 'id, created_at, revealed_at, recipient_profile_id, buyer_profile_id, gift_id_public, secure_token, type, location_id, is_gift, recipient_name, recipient_email, personal_message, video_message_url, occasion, delivery_mode, card_style, scheduled_at, delivered_at, status, expires_at, value_cents, balance_cents, price_paid_cents, calendar_moment_type, calendar_moment_id, calendar_moment_year';

/** The Gift already issued for a payment, if any: the check that makes a repeated webhook or an Admin retry harmless. */
export async function findGiftInstanceForPayment(paymentRowId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(INSTANCE_RETURN_FIELDS)
    .eq('payment_id', paymentRowId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Creates the gift_instances row for a paid LG purchase and, for "Send Now"
 * (or "For Myself"), marks it delivered immediately. Scheduled gifts are
 * left in 'scheduled' status for the delivery job to pick up.
 *
 * @param {object} gift - purchasable gift row (services/lg.checkout.service.js:getPurchasableGift shape)
 * @param {object} paymentRow - payments row (product='lg_gift')
 * @param {object} intent - lg_checkout_intents row (services/lg.checkout.service.js:getCheckoutIntent shape)
 *   — TASK 18: replaces the old `metadata` (Mollie payment.metadata) param.
 *   Personalise data (is_gift/recipient_name/recipient_email/
 *   personal_message/delivery_mode/scheduled_at) is now read from this
 *   persisted, queryable row instead of Mollie's one-shot metadata blob —
 *   the metadata approach was only ever a workaround for there being no
 *   queryable row to read from before the CheckoutIntent existed.
 * @returns {Promise<object>} the new gift_instances row, or the existing one with `alreadyIssued: true` if this payment lost the race
 */
async function attachDeliveryWithRetry(instanceId, intent, gift) {
  if (!intent?.id || gift?.type !== 'offer') return;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await attachDeliveryEntitlement(instanceId, intent.id, gift.id);
      return;
    } catch (err) {
      if (attempt === 2) console.error('[lg.webhook] delivery entitlement could not be saved (paid Gift unaffected):', instanceId, err.message);
    }
  }
}

/** V9: the Gift-linked invitation (idempotent; never fatal for the purchase: the Gift then simply has the neutral Reveal). */
async function attachInvitation(instance, intent, issuedCard) {
  if (!intent?.id) return;
  try {
    const mode = await getIntentPersonalisationMode(intent.id);
    await attachCardTypeToInstance(instance, intent, { mode, cardEnabled: issuedCard ? issuedCard.card_enabled : intent.card_enabled });
  } catch (err) {
    console.error('[lg.webhook] gift-linked invitation failed (non-fatal):', instance.id, err.message);
  }
}

export async function insertGiftInstance(gift, paymentRow, intent) {
  const secure_token = crypto.randomBytes(32).toString('hex');
  const nowUtc = new Date();

  const isGift = !!intent.is_gift;
  const deliveryMode = isGift ? (intent.delivery_mode ?? 'now') : 'now';
  // 'share' (the buyer shares the link themselves) is usable straight away, like 'now', but no email is sent.
  const willDeliverNow = !isGift || deliveryMode === 'now' || deliveryMode === 'share';

  const deliveredAt = willDeliverNow ? nowUtc : null;
  const expiresAt = willDeliverNow ? computeGiftExpiry(gift, nowUtc) : null; // computed properly once actually delivered (see lg.delivery.service.js:markGiftInstanceDelivered)
  const buyerProfileId = await findCustomerIdByEmail(paymentRow.customer_email);

  // Real, serious bug found live (direct user report — charged €70 at
  // Mollie, same flexible gift's REAL credit must be €70 too, not the
  // template's bare lowest-tier `value_cents`/`price_cents`). This is the
  // SAME root cause as lg.checkout.controller.js:payCheckoutIntent's own
  // fix (that one controls what Mollie actually CHARGES; this one controls
  // what the resulting Gift is actually WORTH) — `gift.value_cents` is
  // only ever the lowest tier for a flexible gift, and using it directly
  // here would have delivered a €10 credit regardless of what was paid.
  // `resolveGiftChargeAmountCents` already IS "face value + markup"; for a
  // non-flexible gift it's a no-op (returns `gift.price_cents` unchanged,
  // same as before this fix).
  const realValueCents = gift.is_flexible_value && intent.selected_value_cents != null ? intent.selected_value_cents : gift.value_cents;
  const realPricePaidCents = resolveGiftChargeAmountCents(gift, intent.selected_value_cents, { afterPayment: true });

  // Voucher 1.0: frozen here for good. The intent holds what the buyer saw at Pay; built now only if that step left nothing behind.
  const termsSnapshot = intent.terms_snapshot ?? buildTermsSnapshot(gift, gift.location, { valueCents: realValueCents, priceCents: realPricePaidCents });
  const referenceValueCents = gift.type === 'offer' ? (termsSnapshot.amounts?.reference_value_cents ?? null) : null;
  const voucherTheme = gift.type === 'value' ? resolveVoucherTheme(realValueCents) : resolveVoucherTheme(referenceValueCents);

  const row = {
    secure_token,
    gift_template_id: gift.id,
    location_id: gift.location_id,
    type: gift.type,
    payment_id: paymentRow.id,
    buyer_email: paymentRow.customer_email,
    buyer_name: paymentRow.customer_name,
    buyer_profile_id: buyerProfileId,
    is_gift: isGift,
    recipient_name: intent.recipient_name ?? null,
    recipient_email: isGift ? intent.recipient_email : null,
    personal_message: intent.personal_message ?? null,
    video_message_url: intent.video_message_url ?? null, // 23 Nov 2026: a Self Receive Gift Reveal may carry a video too
    occasion: intent.occasion ?? null,
    recipient_relationship: intent.recipient_relationship ?? null,
    delivery_mode: deliveryMode,
    card_style: intent.card_style ?? 'classic',
    // LocalGifts 1.0 section 6 - the card exactly as bought; editing a template later never changes it.
    card_template_id: isGift ? (intent.card_template_id ?? null) : null,
    card_title: isGift ? (intent.card_title ?? null) : null,
    card_subtitle: isGift ? (intent.card_subtitle ?? null) : null,
    card_content_version: isGift ? (intent.card_content_version ?? null) : null,
    sender_name: intent.sender_name ?? null,
    wrapped_story_id: intent.card_style === 'wrapped' ? (intent.wrapped_story_id ?? null) : null, // the exact story that was previewed and paid
    scheduled_at: deliveryMode === 'scheduled' ? intent.scheduled_at : null,
    scheduled_timezone: deliveryMode === 'scheduled' ? (intent.scheduled_timezone ?? 'Europe/Amsterdam') : null,
    delivered_at: deliveredAt,
    value_cents: realValueCents ?? null,
    balance_cents: gift.type === 'value' ? realValueCents : null,
    price_paid_cents: realPricePaidCents,
    status: willDeliverNow ? GIFT_INSTANCE_STATUS.DELIVERED : GIFT_INSTANCE_STATUS.SCHEDULED,
    expires_at: expiresAt,
    // Review-doc item 7 ("Gift Calendar") — carried forward from the
    // intent exactly like recipient_name/personal_message/etc. above, so
    // the calendar can derive a real Purchased/Sent status (see
    // services/giftCalendar.service.js:computeMomentStatuses).
    calendar_moment_type: intent.calendar_moment_type ?? null,
    calendar_moment_id: intent.calendar_moment_id ?? null,
    calendar_moment_year: intent.calendar_moment_year ?? null,
    voucher_theme: voucherTheme,
    reference_value_cents: referenceValueCents,
    terms_snapshot: termsSnapshot,
    terms_snapshot_version: termsSnapshot.version ?? null,
  };

  // Mollie Connect (8 Dec 2026): paid on the business's own Mollie account = the business already has the money, so the Gift is never
  // part of a LocalGifts payout. Only set for such payments, so this insert keeps working before migration 267.
  if (await paymentAccountOf(paymentRow.id) === 'connect') row.funds_route = 'connect';

  // The unique index on payment_id settles a concurrent duplicate. A collision on a generated id is just retried with fresh ones.
  let data;
  for (let attempt = 0; ; attempt += 1) {
    const { data: inserted, error } = await supabaseAdmin
      .from('gift_instances')
      .insert({ ...row, gift_id_public: generatePublicGiftId(), gift_code: generateGiftCode(), redemption_token: generateRedemptionToken() })
      .select(INSTANCE_RETURN_FIELDS)
      .single();
    if (!error) { data = inserted; break; }
    if (error.code !== '23505') throw error;
    const existing = await findGiftInstanceForPayment(paymentRow.id);
    if (existing) {
      await attachDeliveryWithRetry(existing.id, intent, gift); // a crashed first delivery left none: idempotent
      await attachInvitation({ id: existing.id, buyer_profile_id: buyerProfileId }, intent, null); // V9: idempotent (created once)
      return { ...existing, alreadyIssued: true };
    }
    if (attempt >= 2) throw error;
  }

  // Gift Reveal V10: freeze the occasion key + page-1 copy on the Gift (best effort, never blocks issuance). 23 Nov 2026: a Self Receive
  // Gift with a Gift Reveal has an occasion too (its Reveal can be shared).
  if (isGift || intent.occasion) await attachOccasionSnapshot(data.id, intent.occasion);

  // Home Delivery (migration 227): freeze the sold delivery promise + the giver-verified PC4 on this Gift.
  await attachDeliveryWithRetry(data.id, intent, gift);

  // Gift Flow V4.4 (migration 228): the personal card as bought (on/off, texts, emoji, name on the card), frozen on the Gift.
  let issuedCard = null;
  if (intent.id) issuedCard = await copyCardToInstance(data.id, intent.id).catch((err) => { console.error('[lg.webhook] card copy failed (non-fatal):', err.message); return null; });

  // 23 Nov 2026 purchase flow (migration 236): freeze the popup choice; Self Receive + Gift Reveal gets its Reveal-only share link (once).
  if (intent.id) {
    const cardEnabled = issuedCard?.card_enabled ?? true;
    // V3 (4 Dec 2026): a Self Receive Invitation is shared by the buyer after payment; no Reveal email goes out for it
    const invitation = await getIntentPersonalisationMode(intent.id)
      .then((mode) => selfInvitationActive(intent.id, { isGift: !!intent.is_gift, mode, cardEnabled }))
      .catch(() => false);
    data.reveal_share_token = await attachPurchaseFlowToInstance(data.id, intent, cardEnabled, { invitation })
      .catch((err) => { console.error('[lg.webhook] purchase-flow attach failed (non-fatal):', err.message); return null; });
  }

  // V9 (3 Dec 2026, migration 265): freeze the card type; an Invitation becomes a real invitation (My invitations), created once.
  if (intent.id) await attachInvitation({ id: data.id, buyer_profile_id: buyerProfileId }, intent, issuedCard);

  // Gift Wrapped 2.0: lock the story to this Gift (once). Never fatal for the purchase itself: the Gift already carries wrapped_story_id.
  if (intent.card_style === 'wrapped' && intent.wrapped_story_id) {
    await attachStoryToInstance(intent.wrapped_story_id, data.id).catch((err) => console.error('[lg.webhook] attachStoryToInstance failed (non-fatal):', err.message));
  }

  // Increment quantity_sold — best-effort, not part of the purchase's
  // correctness (a race here at worst slightly over-sells a limited gift,
  // which is an acceptable trade-off for 1.0 rather than a DB-level lock).
  await supabaseAdmin.rpc('increment_gift_quantity_sold', { p_gift_id: gift.id }).then(
    () => {},
    (err) => console.error('[lg.webhook] increment_gift_quantity_sold failed (non-fatal):', err.message)
  );

  return data;
}

/**
 * Marks a payments row (product='lg_gift') paid and links the gift instance.
 */
export async function updateGiftPaymentPaid(paymentRowId, giftInstanceId) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'paid', gift_instance_id: giftInstanceId, paid_at: new Date().toISOString(), processed_at: new Date().toISOString() })
    .eq('id', paymentRowId);

  if (error) throw error;
}

/**
 * Pre-launch QA fix (point 30, "Post-payment failure recovery") —
 * migration 156. Called when the paid-branch of processing a Mollie-
 * confirmed-paid LG gift purchase throws (e.g. insertGiftInstance fails) —
 * records a real, admin-visible breadcrumb on the `payments` row instead
 * of the payment silently staying at 'pending' forever with no trace.
 * Deliberately does NOT change `payments.status` — Mollie genuinely
 * confirmed this payment as paid; that fact must not be lost or
 * misrepresented as if the payment itself failed.
 */
export async function recordLgProcessingFailure(paymentRowId, errorMessage) {
  const { data: current } = await supabaseAdmin.from('payments').select('lg_processing_attempts').eq('id', paymentRowId).maybeSingle();
  const { error } = await supabaseAdmin
    .from('payments')
    .update({
      lg_processing_error: errorMessage,
      lg_processing_failed_at: new Date().toISOString(),
      lg_processing_attempts: (current?.lg_processing_attempts ?? 0) + 1,
    })
    .eq('id', paymentRowId);
  if (error) throw error;
}

/**
 * Clears the failure breadcrumb once processing genuinely succeeds (either
 * the original attempt or a later admin-triggered retry) — leaves
 * `lg_processing_attempts` as a permanent historical count (how many times
 * this payment needed retrying), only clears the "currently stuck" signal
 * (`lg_processing_failed_at`) that Admin's Attention feed keys off.
 */
export async function clearLgProcessingFailure(paymentRowId) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ lg_processing_error: null, lg_processing_failed_at: null })
    .eq('id', paymentRowId);
  if (error) throw error;
}

/**
 * Pre-launch QA fix (point 22) — stores the real Resend message id
 * returned by a successful `sendLgGiftReceivedEmail()` call, so a LATER
 * asynchronous bounce/complaint/delay webhook event (services/
 * resendWebhook.service.js, keyed by this exact id) can be correlated
 * back to the right gift instance. Overwritten on every send/resend
 * attempt — only the most recent send's message id is ever relevant.
 * Never throws — a failure to record the message id must not turn a
 * successful send into an error for the caller.
 */
export async function storeRecipientEmailMessageId(giftInstanceId, messageId) {
  try {
    const { error } = await supabaseAdmin
      .from('gift_instances')
      .update({ recipient_email_message_id: messageId })
      .eq('id', giftInstanceId);
    if (error) throw error;
  } catch (err) {
    console.error('[lg.webhook] storeRecipientEmailMessageId failed (non-fatal):', err.message);
  }
}

/**
 * Records a delivery failure — the gift itself stays valid/untouched per
 * brief §6, only the delivery bookkeeping changes. Never throws; delivery
 * failure must not turn into an unhandled error for the caller.
 *
 * Review #6 options:
 *   - countAttempt (default true): the scheduled-delivery job already bumps
 *     `delivery_attempts` atomically when it CLAIMS an instance (so two
 *     overlapping runs can't both send it), so it passes false here to avoid
 *     double-counting.
 *   - clearDeliveredAt: an email that never left must not keep a
 *     `delivered_at` timestamp (the immediate "Send Now" path stamps it
 *     optimistically at insert time).
 *   - notify (default true): buyer in-app + merchant email. The retrying job
 *     passes false for intermediate retries so people are told once, not 3x.
 *   - willRetry (default false): only the scheduled-delivery job retries, so
 *     only it may let the merchant email promise one.
 */
export async function markGiftInstanceDeliveryFailed(giftInstanceId, errorMessage, { countAttempt = true, clearDeliveredAt = false, notify = true, willRetry = false } = {}) {
  try {
    const { data: current, error: fetchErr } = await supabaseAdmin
      .from('gift_instances')
      .select('delivery_attempts, buyer_profile_id, gift_id_public, recipient_email, location_id, location:locations(partner_id), gift:gifts(title_nl, title_en)')
      .eq('id', giftInstanceId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!current) return;

    const failurePatch = {
      status: GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
      delivery_last_error: errorMessage?.slice(0, 500) ?? null,
    };
    if (countAttempt) failurePatch.delivery_attempts = (current.delivery_attempts ?? 0) + 1;
    if (clearDeliveredAt) failurePatch.delivered_at = null;

    const { error } = await supabaseAdmin
      .from('gift_instances')
      .update(failurePatch)
      .eq('id', giftInstanceId);
    if (error) throw error;

    if (!notify) return;

    // In-app notification for logged-in buyers only (§6.1 of the plan) —
    // guest buyers surface via the admin attention feed instead.
    if (current.buyer_profile_id) {
      createActivity({
        customerId: current.buyer_profile_id,
        type: ACTIVITY_TYPE.LG_GIFT_DELIVERY_FAILED,
        title: 'Delivery delayed',
        description: 'We had trouble delivering your Localgift — retrying automatically.',
        metadata: { gift_id_public: current.gift_id_public },
      });
    }

    // delivery.failed merchant notification (Phase 3, TASK 8) — wired here,
    // not at either individual call site, since BOTH real trigger points
    // (jobs/lgScheduledDelivery.js's scheduled-delivery failure AND
    // controllers/lg.webhook.controller.js's immediate "Send Now" recipient-
    // email failure) already funnel through this one function, same
    // single-wiring-point pattern TASK 4/5/6 established for gift.redeemed.
    // Fire-and-forget, preference-gated, never blocks/throws — this
    // function's own try/catch already guarantees that for everything
    // above, so the same posture applies here.
    const partnerId = current.location?.partner_id ?? null;
    shouldNotify(partnerId, NOTIFICATION_EVENT.DELIVERY_FAILED).then(async (enabled) => {
      if (!enabled) return;
      const recipient = await resolveRecipient(partnerId);
      if (!recipient) return;
      const title = recipient.locale === 'en' ? current.gift?.title_en : current.gift?.title_nl;
      sendLgDeliveryFailedEmail({
        to: recipient.to,
        ownerName: recipient.ownerName,
        giftTitle: title ?? 'Localgift',
        recipientEmail: current.recipient_email ?? 'the recipient',
        failureReason: errorMessage,
        willRetry,
        locale: recipient.locale,
      }).then((result) => console.log('[lg.webhook] delivery.failed merchant email sent:', result.messageId))
        .catch((err) => console.error('[lg.webhook] delivery.failed merchant email failed (non-fatal):', err.message));
    }).catch((err) => console.error('[lg.webhook] delivery.failed notification check failed (non-fatal):', err.message));
  } catch (err) {
    console.error('[lg.webhook] markGiftInstanceDeliveryFailed error (silent):', err.message);
  }
}

/**
 * Resolves the buyer's profiles.id for an LG gift instance, if the buyer
 * checked out while logged in. Guest buyers return null.
 */
export async function findGiftBuyerProfileId(buyerEmail) {
  return findCustomerIdByEmail(buyerEmail);
}

/**
 * Resolves a location's owning partner_id — needed by the sale.paid
 * merchant notification (Phase 3, TASK 8) to look up that business's
 * notification preferences. Returns null if the location can't be found
 * (treated as "no partner to notify", never thrown).
 */
export async function getLocationPartnerId(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('partner_id')
    .eq('id', locationId)
    .maybeSingle();
  if (error) {
    console.error('[lg.webhook] getLocationPartnerId error (silent):', error.message);
    return null;
  }
  return data?.partner_id ?? null;
}

/**
 * Records an "LG payment failed/canceled/expired" activity for the buyer, if
 * they have a registered account. Mirrors webhook.service.js's
 * notifyPaymentNotPaid for passes, but under LG's own activity type.
 */
export async function notifyGiftPaymentNotPaid(paymentRow, status) {
  try {
    const customerId = await findCustomerIdByEmail(paymentRow.customer_email);
    if (!customerId) return;

    await createActivity({
      customerId,
      type: ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED,
      title: 'Payment unsuccessful',
      description: `Localgift purchase — payment ${status}`,
      metadata: { status },
    });
  } catch (err) {
    console.error('[lg.webhook] notifyGiftPaymentNotPaid error (silent):', err.message);
  }
}
