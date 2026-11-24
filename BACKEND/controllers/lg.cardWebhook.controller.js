/**
 * controllers/lg.cardWebhook.controller.js
 *
 * Review-doc item 6 ("LG Card") — mirrors controllers/lg.webhook.controller.js's
 * handleLgGiftWebhook shape exactly. Invoked by controllers/webhook.controller.js
 * once it has identified `payment.metadata.product === 'lg_card'`.
 *
 * Reuses the EXISTING sendLgGiftReceivedEmail/sendLgGiftBuyerReceiptEmail
 * functions as-is (not new bespoke templates) — both already take a plain
 * `giftTitle` string and an optional `locationName`, which is exactly what
 * a card needs ("LocalGifts Card €50", no location at all).
 */

import { sendLgGiftReceivedEmail, sendLgGiftBuyerReceiptEmail } from '../lib/email.js';
import { updatePaymentStatus } from '../services/webhook.service.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';
import { getCheckoutIntent, markIntentPaid, reopenIntentAfterFailedPayment } from '../services/lg.checkout.service.js';
import {
  getPurchasableDenomination,
  insertLgCardInstance,
  getCardPaymentRow,
} from '../services/lg.card.service.js';
import { recordLgProcessingFailure, clearLgProcessingFailure, notifyGiftPaymentNotPaid, storeRecipientEmailMessageId } from '../services/lg.webhook.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';

/** Card-equivalent of updateGiftPaymentPaid — links the payments row to the real lg_cards id. */
async function updateCardPaymentPaid(paymentRowId, lgCardId) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'paid', lg_card_id: lgCardId, paid_at: new Date().toISOString(), processed_at: new Date().toISOString() })
    .eq('id', paymentRowId);
  if (error) throw error;
}

function cardTitle(valueCents, locale) {
  return locale === 'en' ? `LocalGifts Card €${valueCents / 100}` : `LocalGifts Kaart €${valueCents / 100}`;
}

/**
 * Mirrors lg.webhook.controller.js:processPaidLgGiftPurchase — same
 * try/catch-and-breadcrumb discipline (money-critical: Mollie already
 * confirmed paid, so a failure here must never silently lose the purchase).
 */
export async function processPaidLgCardPurchase(paymentRow, intent, paymentRowId) {
  let card;
  try {
    const denomination = await getPurchasableDenomination(intent.lg_card_value_cents);
    if (!denomination) throw new Error(`LG card denomination not found/inactive: ${intent.lg_card_value_cents}`);

    card = await insertLgCardInstance({ intent, denomination, paymentRowId });
    await updateCardPaymentPaid(paymentRowId, card.id);
    await markIntentPaid(intent.id);
    await clearLgProcessingFailure(paymentRowId);
  } catch (err) {
    captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'LG Card post-payment processing failed — Mollie confirmed paid, but no lg_cards row could be created', {
      paymentRowId, checkoutIntentId: intent.id, error: err.message, stack: err.stack,
    });
    await recordLgProcessingFailure(paymentRowId, err.message).catch((breadcrumbErr) => {
      captureCriticalFailure(FAILURE_CATEGORY.SERVER, 'Failed to record LG Card processing-failure breadcrumb itself', { paymentRowId, error: breadcrumbErr.message });
    });
    return { ok: false, error: err.message };
  }

  console.log(`[lg.cardWebhook] LG card instance created | id=${card.id} | status=${card.delivery_mode === 'scheduled' ? 'scheduled' : 'delivered'}`);

  const title = cardTitle(card.value_cents, paymentRow.locale ?? 'nl');

  // Awaited below, same reason as lg.webhook.controller.js: the function may freeze once the 200 is returned.
  const sends = [];
  sends.push(sendLgGiftBuyerReceiptEmail({
    to: paymentRow.customer_email,
    buyerName: paymentRow.customer_name,
    giftTitle: title,
    isGift: card.is_gift,
    recipientName: card.recipient_name,
    deliveryMode: card.delivery_mode,
    scheduledAt: card.scheduled_at,
    locationName: null, // a card has no single selling location
    amountCents: paymentRow.amount_cents,
    cardFeeCents: intent.service_fee_cents ?? 0,
    videoFeeCents: intent.video_fee_cents ?? 0,
    reference: paymentRow.mollie_payment_id ?? paymentRowId,
    locale: paymentRow.locale ?? 'nl',
    idempotencyKey: `lg-receipt:${paymentRowId}`,
  }).catch((err) => captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'LG Card buyer receipt email failed to send', { lgCardId: card.id, error: err.message })));

  if (card.delivered_at && card.is_gift && card.recipient_email && card.delivery_mode !== 'share') {
    sends.push(sendLgGiftReceivedEmail({
      to: card.recipient_email,
      recipientName: card.recipient_name,
      senderName: intent.sender_name ?? paymentRow.customer_name,
      secureToken: card.secure_token,
      occasion: intent.occasion,
      locale: paymentRow.locale ?? 'nl',
      idempotencyKey: `lg-gift-first:${card.id}`,
      // Real bug, direct user report — see lib/email.js's own updated doc
      // comment: a card's secure_token lives in lg_cards, not
      // gift_instances, so the default 'gifts/reveal' path 404'd.
      revealPath: 'cards/reveal',
    }).then((result) => storeRecipientEmailMessageId(card.id, result.messageId)).catch((err) => {
      captureCriticalFailure(FAILURE_CATEGORY.EMAIL, 'LG Card recipient email failed to send', {
        lgCardId: card.id, recipientEmail: card.recipient_email, error: err.message,
      });
    }));
  }

  await Promise.allSettled(sends);
  return { ok: true, card };
}

/**
 * Handles a webhook event for an LG Card purchase
 * (metadata.product === 'lg_card') — same status branching as
 * handleLgGiftWebhook.
 */
export async function handleLgCardWebhook({ paymentRowId, status, metadata }) {
  const paymentRow = await getCardPaymentRow(paymentRowId);
  if (!paymentRow) {
    console.error('[lg.cardWebhook] LG card payment row not found for id:', paymentRowId);
    return;
  }

  const intentId = paymentRow.checkout_intent_id ?? metadata?.intentId;
  const intent = intentId ? await getCheckoutIntent(intentId) : null;
  if (!intent) {
    console.error('[lg.cardWebhook] LG card checkout intent not found for payment:', paymentRowId, 'intentId:', intentId);
    return;
  }

  if (status === 'paid') {
    await processPaidLgCardPurchase(paymentRow, intent, paymentRowId);
    return;
  }

  if (['failed', 'canceled', 'expired'].includes(status)) {
    await updatePaymentStatus(paymentRowId, status);
    await reopenIntentAfterFailedPayment(intent.id);
    notifyGiftPaymentNotPaid(paymentRow, status);
    console.log(`[lg.cardWebhook] LG card payment ${status} | paymentRowId=${paymentRowId}`);
    return;
  }

  console.log(`[lg.cardWebhook] LG card unhandled status "${status}" | paymentRowId=${paymentRowId}`);
}
