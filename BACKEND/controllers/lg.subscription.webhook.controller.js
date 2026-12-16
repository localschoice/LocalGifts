/**
 * controllers/lg.subscription.webhook.controller.js
 *
 * Localgifts SUBSCRIPTION branch of the Mollie webhook (Phase 2, TASK 3) —
 * separate from controllers/lg.webhook.controller.js (gift purchases), same
 * one-concern-per-file split as the service layer
 * (services/lg.subscription.webhook.service.js). Invoked by
 * controllers/webhook.controller.js once it identifies
 * `payment.metadata.kind === 'lg_subscription'` — the shared entry point
 * still owns the Mollie fetch + idempotency lock.
 *
 * Two distinct shapes of "the same metadata.kind" arrive here, told apart
 * by whether `subscriptionId` is present:
 *   - First payment (checkout via lg.subscription.service.js:startPlanSelection):
 *     metadata = { kind, partnerId, planType, priceCents, mollieCustomerId }
 *   - Recurring charge (Mollie copies the Subscription object's own metadata
 *     onto every generated payment — set in activateSubscriptionAndCreateMollieSubscription
 *     below): metadata = { kind, subscriptionId }
 */

import mollieClient from '../lib/mollie.js';
import { MOLLIE_ACCOUNT, webhookUrlFor } from '../lib/mollieAccounts.js';
import { LG_SUBSCRIPTION_INTERVAL, LG_SUBSCRIPTION_PLANS } from '../constants/lgSubscriptions.js';
import {
  activateSubscription,
  setMollieSubscriptionId,
  getSubscriptionById,
  recordInvoice,
  extendSubscriptionPeriod,
  markPastDue,
  updateSubscriptionAttemptStatus,
} from '../services/lg.subscription.webhook.service.js';

import { getOfferById, offerIsConsistent, logOfferAlert, lockOfferToSubscription } from '../services/selectedPartnerOffer.service.js';

export async function handleLgSubscriptionWebhook({ status, metadata, molliePaymentId, mollie = null }) {
  if (metadata.subscriptionId) {
    return handleRecurringCharge({ status, subscriptionId: metadata.subscriptionId, molliePaymentId });
  }
  return handleFirstPayment({ status, metadata, molliePaymentId, mollie });
}

/**
 * First payment for a brand-new (or resubscribing) partner.
 *   - 'paid'                        → activate the subscription row, create
 *                                      the Mollie recurring Subscription,
 *                                      record the paid invoice
 *   - 'failed'/'canceled'/'expired' → no lg_subscriptions row exists yet
 *                                      (mirrors gift/pass webhooks: rows
 *                                      are only created on 'paid') — but,
 *                                      per client doc "LG - Review" point
 *                                      5, the ATTEMPT row created before
 *                                      redirect (`lg_subscription_attempts`)
 *                                      IS updated with the real outcome, so
 *                                      the plan-selection screen can show a
 *                                      real FAILED/EXPIRED/CANCELLED status
 *                                      instead of silently falling back to
 *                                      the plan-selection form.
 */
async function handleFirstPayment({ status, metadata, molliePaymentId, mollie = null }) {
  const { partnerId, planType, priceCents, mollieCustomerId } = metadata;

  if (status !== 'paid') {
    console.log(`[lg.subscription.webhook] First payment ${status} for partner=${partnerId} — no subscription created`);
    await updateSubscriptionAttemptStatus(molliePaymentId, status);
    return;
  }

  // Selected Partners (15 Dec 2026): a payment made for an offer must still match that offer's snapshot. A payment for an
  // offer that was reissued in the meantime (or does not match) is held for Admin instead of activating anything.
  let offer = null;
  if (metadata.offerId) {
    offer = await getOfferById(metadata.offerId);
    const valid = !!offer
      && offer.partner_id === partnerId
      && offerIsConsistent(offer)
      && offer.total_cents === Number(priceCents)
      && ['approved', 'paid'].includes(offer.status);
    if (!valid) {
      await updateSubscriptionAttemptStatus(molliePaymentId, 'held');
      await logOfferAlert(partnerId, { offerId: metadata.offerId, problem: 'payment_for_inactive_offer', details: { mollie_payment_id: molliePaymentId, offer_status: offer?.status ?? null, paid_cents: Number(priceCents) } });
      return;
    }
  }

  await updateSubscriptionAttemptStatus(molliePaymentId, 'paid');
  const subscription = await activateSubscription({ partnerId, planType, priceCents, mollieCustomerId, offer });
  if (offer) await lockOfferToSubscription(offer.id, subscription.id);
  console.log(`[lg.subscription.webhook] Subscription activated | partner=${partnerId} | plan=${planType} | subscription=${subscription.id}`);

  const invoice = await recordInvoice({
    subscriptionId: subscription.id,
    partnerId,
    amountCents: priceCents,
    status: 'paid',
    molliePaymentId,
    paid: true,
  });

  // A repeat delivery must not start a second recurring charge. Both conditions are needed: a resubscribing partner still carries the old
  // Mollie id on a real first delivery, and a repeat whose first run failed to create the subscription should try again.
  if (!invoice.recorded && subscription.mollie_subscription_id) {
    console.log(`[lg.subscription.webhook] Repeat delivery, subscription already set up | subscription=${subscription.id} | payment=${molliePaymentId}`);
    return;
  }

  // Create the Mollie recurring Subscription that drives future annual
  // charges — no `times` limit, so it renews indefinitely until cancelled
  // (contrast with LC's fixed times:11 installment plan for a 1year pass;
  // LG's subscription is genuinely ongoing, not a fixed-length payment
  // plan). Non-fatal on error, matching
  // webhook.service.js:createSubscriptionForPass's own discipline — the
  // subscription row and its first paid invoice must not be lost even if
  // the recurring-Subscription creation fails; logs loudly for manual
  // follow-up instead.
  try {
    const planLabel = offer ? 'Selected Partner' : LG_SUBSCRIPTION_PLANS[planType].label;
    // Mollie Connect: the recurring Subscription lives on the same account as the first payment (its customer and mandate are there).
    const account = mollie?.account ?? MOLLIE_ACCOUNT.LEGACY;
    const mollieSubscription = await (mollie?.client ?? mollieClient).customerSubscriptions.create({
      customerId: mollieCustomerId,
      amount: { currency: 'EUR', value: (priceCents / 100).toFixed(2) },
      interval: LG_SUBSCRIPTION_INTERVAL,
      description: `Localgifts — ${planLabel} subscription`,
      webhookUrl: webhookUrlFor(account),
      metadata: { kind: 'lg_subscription', subscriptionId: subscription.id }, // Mollie copies this onto every generated recurring payment
    });

    await setMollieSubscriptionId(subscription.id, mollieSubscription.id);
    console.log(`[lg.subscription.webhook] Mollie subscription created | subscription=${subscription.id} | mollie_subscription=${mollieSubscription.id}`);
  } catch (err) {
    console.error(`[lg.subscription.webhook] Mollie subscription creation FAILED (needs manual follow-up) | subscription=${subscription.id}:`, err.message);
  }
}

/**
 * A Mollie-Subscription-triggered recurring charge.
 *   - 'paid'                        → record the paid invoice, extend
 *                                      current_period_end by another year,
 *                                      clear past_due if it had been set
 *   - 'failed'/'canceled'/'expired' → record the failed invoice, mark
 *                                      past_due — does NOT cancel the
 *                                      Mollie subscription or cut access;
 *                                      Mollie retries on its own schedule
 *                                      (see services/lg.subscription.webhook.service.js:markPastDue
 *                                      for the full reasoning vs. LC's
 *                                      immediate-invalidate pattern)
 */
async function handleRecurringCharge({ status, subscriptionId, molliePaymentId }) {
  const subscription = await getSubscriptionById(subscriptionId);
  if (!subscription) {
    console.error('[lg.subscription.webhook] Recurring charge for unknown subscription:', subscriptionId);
    return;
  }

  if (status === 'paid') {
    const invoice = await recordInvoice({
      subscriptionId,
      partnerId: subscription.partner_id,
      amountCents: subscription.price_cents,
      status: 'paid',
      molliePaymentId,
      paid: true,
    });
    // Without this a repeat delivery would add a second year for one payment.
    if (!invoice.recorded) {
      console.log(`[lg.subscription.webhook] Repeat delivery, already recorded | subscription=${subscriptionId} | payment=${molliePaymentId}`);
      return;
    }
    await extendSubscriptionPeriod(subscriptionId, subscription.current_period_end);
    console.log(`[lg.subscription.webhook] Recurring charge paid | subscription=${subscriptionId}`);
    return;
  }

  if (['failed', 'canceled', 'expired'].includes(status)) {
    const invoice = await recordInvoice({
      subscriptionId,
      partnerId: subscription.partner_id,
      amountCents: subscription.price_cents,
      status: 'failed',
      molliePaymentId,
      paid: false,
    });
    if (!invoice.recorded) {
      console.log(`[lg.subscription.webhook] Repeat delivery, already recorded | subscription=${subscriptionId} | payment=${molliePaymentId}`);
      return;
    }
    await markPastDue(subscriptionId, subscription.partner_id);
    console.log(`[lg.subscription.webhook] Recurring charge ${status} — subscription marked past_due (access retained, Mollie retrying) | subscription=${subscriptionId}`);
    return;
  }

  console.log(`[lg.subscription.webhook] Unhandled recurring charge status "${status}" | subscription=${subscriptionId}`);
}
