/**
 * controllers/lg.webhook.controller.js
 *
 * Localgifts branch of the Mollie webhook, extracted out of
 * controllers/webhook.controller.js (Phase 1 decoupling — see
 * BACKEND/LG_BACKEND_ASSESSMENT.md). Invoked by controllers/webhook.controller.js
 * once it has identified `payment.metadata.product === 'lg_gift'` — the
 * shared entry point still owns the Mollie fetch + idempotency lock, since
 * the product isn't known until metadata is read.
 */

import { sendLgGiftReceivedEmail, sendLgGiftBuyerReceiptEmail, sendLgNewSaleEmail } from '../lib/email.js';
import { updatePaymentStatus } from '../services/webhook.service.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';
import {
  getGiftPaymentRow,
  getGiftTemplateById,
  getCheckoutIntent,
  markIntentPaid,
  reopenIntentAfterFailedPayment,
} from '../services/lg.checkout.service.js';
import {
  findGiftInstanceForPayment,
  insertGiftInstance,
  updateGiftPaymentPaid,
  markGiftInstanceDeliveryFailed,
  storeRecipientEmailMessageId,
  notifyGiftPaymentNotPaid,
  getLocationPartnerId,
  recordLgProcessingFailure,
  clearLgProcessingFailure,
} from '../services/lg.webhook.service.js';
import { shouldNotify, resolveRecipient } from '../services/business.notificationPreferences.service.js';
import { NOTIFICATION_EVENT } from '../constants/lgNotifications.js';
import { attachDeliveryEntitlement } from '../services/lg.homeDelivery.service.js';
import { sendPurchaseEvent } from '../services/metaCapi.service.js';
import { deliverRevealShareEmail } from '../services/lg.purchaseFlow.service.js';
import { ensureReceiptCodeOnRetry, issueReceiptCodeForPaidGift } from '../services/lg.giftReceiptCode.service.js';

// 30 Nov 2026 (checkout brief 02): Receive Yourself + Gift Reveal - the Reveal-only email to the person named on Step 3. Sent once (the
// service claims the row first); a failure is reported and never fails the purchase. The Gift itself stays with the buyer.
function sendRevealShareOnce(instance, paymentRow) {
  if (instance.is_gift !== false) return Promise.resolve();
  return deliverRevealShareEmail(instance.id, { locale: paymentRow.locale ?? 'nl' })
    .catch((err) => captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'LG Gift Reveal share email failed to send', { giftInstanceId: instance.id, error: err.message }));
}

/**
 * Pre-launch QA fix (point 30, "Post-payment failure recovery") — the real
 * money-critical chain (gift lookup, gift-instance creation, marking the
 * payment/intent paid) is now wrapped in its own try/catch and extracted
 * into a standalone, reusable function, so BOTH the real webhook path AND
 * a real admin manual-retry action (services/admin.lg.service.js:
 * retryStuckLgPayment) call the exact same code — one implementation, not
 * two that could drift.
 *
 * On failure: records a real breadcrumb on the `payments` row
 * (recordLgProcessingFailure, migration 156) instead of the payment
 * silently staying at 'pending' forever with nothing to show for it, and
 * captures a critical-failure alert. Does NOT rethrow — a throw here would
 * otherwise bubble up to controllers/webhook.controller.js's own outer
 * catch-all, which already returns 200 to Mollie regardless (per that
 * file's own documented policy); catching it here instead means this
 * function's own, more specific breadcrumb-writing behavior actually runs,
 * rather than relying on the generic outer catch to eventually get there.
 *
 * @returns {Promise<{ok: true, instance: object} | {ok: false, error: string}>}
 */
export async function processPaidLgGiftPurchase(paymentRow, intent, paymentRowId) {
  let gift, instance;
  try {
    gift = await getGiftTemplateById(intent.gift_template_id);
    if (!gift) throw new Error(`LG gift template not found: ${intent.gift_template_id}`);

    // Voucher 1.0: one Gift per payment, however often this runs. A repeat only finishes the bookkeeping; the emails and the
    // quantity_sold increment belong to the single run that really created the Gift.
    const existing = await findGiftInstanceForPayment(paymentRowId);
    instance = existing ? { ...existing, alreadyIssued: true } : await insertGiftInstance(gift, paymentRow, intent);
    // Home Delivery: a repeat run also (idempotently) finishes the delivery promise a crashed first run may have left out.
    if (existing && gift.type === 'offer') await attachDeliveryEntitlement(existing.id, intent.id, gift.id).catch((err) => console.error('[lg.webhook] delivery entitlement retry failed (non-fatal):', err.message));
    await updateGiftPaymentPaid(paymentRowId, instance.id);
    await markIntentPaid(intent.id);
    await clearLgProcessingFailure(paymentRowId); // clears any earlier failed attempt's breadcrumb now that this one succeeded
  } catch (err) {
    captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'LG Gift post-payment processing failed — Mollie confirmed paid, but no gift_instances row could be created', {
      paymentRowId, checkoutIntentId: intent.id, error: err.message, stack: err.stack,
    });
    await recordLgProcessingFailure(paymentRowId, err.message).catch((breadcrumbErr) => {
      // The breadcrumb write itself failing is the one scenario this
      // function genuinely cannot recover from silently — a second,
      // distinct alert, not swallowed into the one above.
      captureCriticalFailure(FAILURE_CATEGORY.SERVER, 'Failed to record LG processing-failure breadcrumb itself', { paymentRowId, error: breadcrumbErr.message });
    });
    return { ok: false, error: err.message };
  }

  // Gift security (7 Dec 2026): a Gift the buyer shares themselves gets its Receipt code now (idempotent). A failure never fails the
  // purchase: the Gift then opens with its link, and the signed-in sender can still make a code with "New code" in Given.
  const receipt = instance.is_gift && instance.delivery_mode === 'share'
    ? await (instance.alreadyIssued ? ensureReceiptCodeOnRetry(instance) : issueReceiptCodeForPaidGift(instance)).catch((err) => {
      captureCriticalFailure(FAILURE_CATEGORY.SERVER, 'LG Receipt code could not be issued for a shared Gift', { giftInstanceId: instance.id, error: err.message });
      return null;
    })
    : null;

  if (instance.alreadyIssued) {
    console.log(`[lg.webhook] LG gift instance already issued | id=${instance.id}`);
    await sendRevealShareOnce(instance, paymentRow); // finishes a Reveal email a crashed / failed first run left unsent; never a second one
    return { ok: true, instance };
  }

  // TASK 34, SEC-01 fix (2026-09-06): `gift_id_public` IS the customer's
  // human-readable secret redemption code (services/lg.scan.service.js's
  // own `getGiftInstanceForScan(gift_id_public)` — the exact lookup a
  // staff-side redemption uses) — a real credential per spec §4/§16
  // ("Gift secure_token/QR/code are credentials and must never appear in
  // logs or analytics"), and this line printed it to the server console
  // on EVERY real purchase. Fixed to log the internal `instance.id`
  // instead (still traceable for debugging, not a usable code).
  console.log(`[lg.webhook] LG gift instance created | id=${instance.id} | status=${instance.status}`);

  const title = paymentRow.locale === 'en' ? gift.title_en : gift.title_nl;

  // A2: everything below is awaited at the end of this function: on Vercel the function may freeze once the 200 is returned, and a paid-for
  // email must not depend on that. A failed send still never fails the purchase; each promise handles its own error.
  const sends = [];

  // Buyer receipt — always sent, and only to the buyer.
  // Pre-launch 50-point check #17 fix — locationName/amountCents/reference
  // added (all real, already-available data — see this project's own
  // SEC-01 comment above on why `reference` is Mollie's payment id, never
  // `gift.gift_id_public`).
  sends.push(sendLgGiftBuyerReceiptEmail({
    to: paymentRow.customer_email,
    buyerName: paymentRow.customer_name,
    giftTitle: title,
    isGift: instance.is_gift,
    recipientName: instance.recipient_name,
    deliveryMode: instance.delivery_mode,
    cardStyle: instance.card_style ?? 'classic',
    scheduledAt: instance.scheduled_at,
    locationName: gift.location?.name ?? null,
    // UXUI pack §9/§11 — a receipt's "Amount" must match what actually left
    // the buyer's card (gift price + the platform's own service/video
    // fees), not just the Gift's own price — `paymentRow.amount_cents` is
    // the real total Mollie charged; `instance.price_paid_cents` (used
    // elsewhere, e.g. the merchant sale-notification email just below) is
    // deliberately gift-only, since that's the business's own revenue
    // figure, not what the buyer paid in total.
    amountCents: paymentRow.amount_cents,
    // UXUI pack §5/§6 follow-up (direct user report) — the receipt only
    // ever showed the amount paid, never the actual spendable credit for a
    // Flexible Value gift (markup paid on top isn't part of the credit).
    valueCents: instance.value_cents,
    // Review #22/#39 - the new receipt lists the Gift amount, service fee and total separately.
    giftAmountCents: instance.price_paid_cents,
    cardFeeCents: intent.service_fee_cents ?? 0, // the Gift Service; only what the intent actually charged
    videoFeeCents: intent.video_fee_cents ?? 0,
    revealShareToken: instance.is_gift ? null : (instance.reveal_share_token ?? null), // Self Receive + Gift Reveal only
    receiptCode: instance.buyer_profile_id ? null : (receipt?.code ?? null), // a guest buyer has no Given page: the code comes with the receipt
    isValueGift: instance.type === 'value',
    reference: paymentRow.mollie_payment_id ?? paymentRowId,
    locale: paymentRow.locale ?? 'nl',
    idempotencyKey: `lg-receipt:${paymentRowId}`,
  }).catch((err) => captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'LG buyer receipt email failed to send', { giftInstanceId: instance.id, error: err.message })));

  // Recipient email (G01) — only for an immediately-delivered gift ("For
  // Myself" never sends one; the buyer opens their own gift from the
  // confirmation page instead). Scheduled gifts are emailed by the
  // delivery job when they actually deliver.
  // A 'share' Gift never gets one: the buyer passes the link on themselves.
  if (instance.status === 'delivered' && instance.is_gift && instance.recipient_email && instance.delivery_mode !== 'share') {
    sends.push(sendLgGiftReceivedEmail({
      to: instance.recipient_email,
      recipientName: instance.recipient_name,
      senderName: intent.sender_name ?? paymentRow.customer_name, // the name on the Gift, as the reveal page shows it
      secureToken: instance.secure_token,
      // Bug fix: this call never passed occasion through, so every
      // immediately-delivered ("Send Now") recipient email fell straight
      // to the generic banner text regardless of what the buyer actually
      // picked at Personalise — confirmed live (client-reported). The
      // scheduled-delivery job had the identical bug, fixed alongside this
      // one (jobs/lgScheduledDelivery.js). `instance.occasion` is already
      // selected by insertGiftInstance (services/lg.webhook.service.js).
      occasion: instance.occasion,
      locale: paymentRow.locale ?? 'nl',
      idempotencyKey: `lg-gift-first:${instance.id}`,
    }).then((result) =>
      // Pre-launch QA fix (point 22) — capture the real Resend message
      // id so a later bounce webhook event can find this instance.
      storeRecipientEmailMessageId(instance.id, result.messageId)
    ).catch((err) => {
      // Delivery failure must not lose the gift — register it, don't throw.
      // Pre-launch QA fix (point 50, "Monitoring") — this is the single
      // most money-critical email failure in the app (a customer paid,
      // and their recipient's gift email genuinely failed to send) — was
      // a console.error line only before this, invisible unless someone
      // was watching logs at that exact moment.
      captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'LG recipient gift-received email failed to send', {
        giftInstanceId: instance.id, recipientEmail: instance.recipient_email, error: err.message,
      });
      return markGiftInstanceDeliveryFailed(instance.id, err.message, { clearDeliveredAt: true });
    }));
  }

  // sale.paid merchant notification (Phase 3, TASK 8) — fire-and-forget,
  // preference-gated, never blocks this handler or the webhook response
  // it's part of. Checks the SELLING location's owning partner's
  // preference, per the brief.
  sends.push(getLocationPartnerId(gift.location_id).then(async (partnerId) => {
    const enabled = await shouldNotify(partnerId, NOTIFICATION_EVENT.SALE_PAID);
    if (!enabled) return;
    const recipient = await resolveRecipient(partnerId);
    if (!recipient) return;
    const notifyTitle = recipient.locale === 'en' ? gift.title_en : gift.title_nl;
    return sendLgNewSaleEmail({
      to: recipient.to,
      ownerName: recipient.ownerName,
      giftTitle: notifyTitle,
      // Real bug found live, same class as insertGiftInstance's own fix —
      // `gift.price_cents` is only ever the lowest tier for a flexible
      // gift; the merchant would be told they made a €10 sale when they
      // were actually just paid €70. `instance.price_paid_cents` (the
      // buyer receipt email, right above, already correctly uses this) is
      // the real, resolved amount.
      amountCents: instance.price_paid_cents,
      locale: recipient.locale,
      idempotencyKey: `lg-sale:${instance.id}`,
    }).then((result) => console.log('[lg.webhook] sale.paid merchant email sent:', result.messageId))
      .catch((err) => console.error('[lg.webhook] sale.paid merchant email failed (non-fatal):', err.message));
  }).catch((err) => console.error('[lg.webhook] sale.paid notification check failed (non-fatal):', err.message)));

  // Tracking option B: Meta Conversions API Purchase, only after the Gift is issued and only once (the alreadyIssued return above),
  // only with the buyer's marketing consent and the META_* env vars. sendPurchaseEvent never throws; awaited with the emails for the
  // same Vercel-freeze reason. event_id = the payment row id (dedupe with the browser Pixel).
  sends.push(sendPurchaseEvent({ paymentRow, intent, paymentRowId, gift }));

  sends.push(sendRevealShareOnce(instance, paymentRow));

  await Promise.allSettled(sends);
  return { ok: true, instance };
}

/**
 * Handles a webhook event for a Localgifts purchase (metadata.product === 'lg_gift'):
 *   - 'paid'                        → create the gift_instances row, deliver
 *                                      immediately (For Myself / Send Now) or
 *                                      leave 'scheduled' for the delivery job
 *   - 'failed'/'canceled'/'expired' → mark payment, notify buyer if registered
 *   - 'refunded'                    → no DB action here — the refund is
 *                                      triggered synchronously from the admin
 *                                      refund endpoint (mirrors LC Order's
 *                                      declined/refund flow); this webhook is
 *                                      just Mollie's async confirmation
 *
 * `updatePaymentStatus` is the one import from services/webhook.service.js —
 * it's a generic `payments` row update (status + processed_at), identical
 * for every product on the shared `payments` table, not LC-specific logic.
 */
export async function handleLgGiftWebhook({ paymentRowId, status, metadata }) {
  const paymentRow = await getGiftPaymentRow(paymentRowId);
  if (!paymentRow) {
    console.error('[lg.webhook] LG payment row not found for id:', paymentRowId);
    return;
  }

  // TASK 18: personalise data (mode/recipient/message/scheduled_at) is read
  // from the persisted CheckoutIntent, not Mollie metadata — metadata is now
  // only { paymentRowId, intentId, product }, kept minimal on purpose (see
  // controllers/lg.checkout.controller.js:payCheckoutIntent). Falls back to
  // metadata.intentId if the payments-row FK somehow isn't set (defensive
  // only — createPendingGiftPayment always sets checkout_intent_id today).
  const intentId = paymentRow.checkout_intent_id ?? metadata?.intentId;
  const intent = intentId ? await getCheckoutIntent(intentId) : null;
  if (!intent) {
    console.error('[lg.webhook] LG checkout intent not found for payment:', paymentRowId, 'intentId:', intentId);
    return;
  }

  if (status === 'paid') {
    await processPaidLgGiftPurchase(paymentRow, intent, paymentRowId);
    return;
  }

  if (['failed', 'canceled', 'expired'].includes(status)) {
    // Voucher 1.0: an out-of-order event must not undo a verified payment, or a Gift already issued for it.
    if (paymentRow.status === 'paid' || paymentRow.gift_instance_id || paymentRow.lg_processing_failed_at) {
      console.log(`[lg.webhook] Ignoring late "${status}" for a paid LG payment | paymentRowId=${paymentRowId}`);
      return;
    }
    await updatePaymentStatus(paymentRowId, status);
    // TASK 18: the CheckoutIntent survives a dead payment attempt (§8: "retry
    // may reuse the valid CheckoutIntent") — reopen it so the buyer's next
    // "Pay" tap starts a fresh Mollie payment against the SAME intent
    // instead of the frontend having to re-create one from scratch.
    await reopenIntentAfterFailedPayment(intent.id);
    notifyGiftPaymentNotPaid(paymentRow, status);
    console.log(`[lg.webhook] LG payment ${status} | paymentRowId=${paymentRowId}`);
    return;
  }

  console.log(`[lg.webhook] LG unhandled status "${status}" | paymentRowId=${paymentRowId}`);
}
