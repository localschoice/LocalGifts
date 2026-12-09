/**
 * controllers/webhook.controller.js
 *
 * Handles POST /api/webhook/mollie — Mollie payment status webhook.
 *
 * Critical rules:
 *   1. ALWAYS return HTTP 200 — a non-2xx causes Mollie to retry indefinitely.
 *   2. NEVER trust the webhook body — always re-fetch status from Mollie API.
 *   3. Idempotency via INSERT ON CONFLICT DO NOTHING (race-condition safe).
 *   4. Email failure must NEVER block the response.
 *   5. Referral attribution must NEVER block the response.
 */

import { mollieForWebhook } from '../services/molliePaymentAccount.service.js';
import { sendPassConfirmationEmail } from '../lib/email.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';
import { SUBSCRIPTION_PASS_TYPES } from '../constants/passes.js';
import {
  acquireIdempotencyLock,
  getPaymentRow,
  insertPass,
  updatePaymentPaid,
  updatePaymentStatus,
  notifyPaymentNotPaid,
  invalidatePassByPayment,
  applyUserReferral,
  applyPartnerReferral,
  linkPassToCustomer,
  createSubscriptionForPass,
  getPassForRecurringPayment,
  insertRecurringPaymentRow,
  extendPassExpiration,
  invalidateRecurringPass,
} from '../services/webhook.service.js';
import { handleLgGiftWebhook } from './lg.webhook.controller.js';
import { reconcileRefundForMolliePayment } from '../services/lg.refund.service.js';
import { syncChargebackForMolliePayment, chargedBackCents } from '../services/lg.chargeback.service.js';
import { handleLgCardWebhook } from './lg.cardWebhook.controller.js';
import { handleLgSubscriptionWebhook } from './lg.subscription.webhook.controller.js';
import { getOrderRow, markOrderPlaced, markOrderPaymentFailed, notifyOrderPlaced, maybeAutoAcceptDineInOrder } from '../services/order.service.js';

// ─── Controller ───────────────────────────────────────────────────────────────

/**
 * POST /api/webhook/mollie
 *
 * Mollie sends: application/x-www-form-urlencoded  { id: 'tr_xxxxxxxx' }
 * Express parses this via express.urlencoded() — available as req.body.id
 */
export async function mollieWebhook(req, res) {
  try {
    // ── 1. Read payment ID ────────────────────────────────────────────────────
    const molliePaymentId = req.body?.id;

    if (!molliePaymentId) {
      console.warn('[webhook] Missing payment id in body');
      return res.status(400).json({ error: 'Missing payment id' });
    }

    // ── 2. Fetch real status from Mollie (never trust the body alone) ─────────
    // Mollie Connect (8 Dec 2026): ?account= says which Mollie account the payment lives on (legacy when absent). It only picks where
    // we look; the payment is always re-fetched from Mollie, so a forged value finds nothing.
    let payment;
    let mollie;
    try {
      mollie = await mollieForWebhook(typeof req.query?.account === 'string' ? req.query.account : null, molliePaymentId);
      if (!mollie) {
        console.warn(`[webhook] No Mollie account found for ${molliePaymentId} (account=${req.query?.account})`);
        return res.status(200).send('ok');
      }
      payment = await mollie.client.payments.get(molliePaymentId, mollie.params);
    } catch (err) {
      // Pre-launch QA fix (point 50, "Monitoring") — a real, separate
      // failure branch from the outer catch-all (line ~144-ish below):
      // this one fires when Mollie's own API rejects/can't be reached for
      // a payment id Mollie itself just told us about — a genuine "payment"
      // category failure, not caught by the outer instrumentation.
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Failed to fetch payment status from Mollie API', {
        molliePaymentId, error: err.message,
      });
      return res.status(200).send('ok'); // still 200 — Mollie should not retry for our API errors
    }

    const status = payment.status; // 'paid' | 'failed' | 'canceled' | 'expired' | 'refunded' | ...

    console.log(`[webhook] Received | id=${molliePaymentId} | status=${status}`);

    // ── 2b. LG refund progress ────────────────────────────────────────────────
    // A refund's status change arrives as a call for its payment, whose status stays 'paid', so the lock below would drop it.
    if (payment.metadata?.product === 'lg_gift') {
      try {
        await reconcileRefundForMolliePayment(molliePaymentId);
      } catch (refundErr) {
        console.error('[webhook] LG refund reconcile failed (Admin can reconcile by hand):', refundErr.message);
      }
      // A chargeback also arrives with status still 'paid' (services/lg.chargeback.service.js).
      try {
        const outcome = await syncChargebackForMolliePayment(payment);
        if (outcome === 'locked' || outcome === 'released') console.log(`[webhook] LG chargeback ${outcome} | id=${molliePaymentId}`);
      } catch (cbErr) {
        console.error('[webhook] LG chargeback sync failed:', cbErr.message);
      }
    } else if (chargedBackCents(payment) > 0) {
      // Other products (passes, subscriptions, cards, orders): no automatic action yet, but never silent.
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback on a non-Gift payment - handle by hand', {
        mollie_payment_id: molliePaymentId,
        product: payment.metadata?.product ?? null,
        charged_back_cents: chargedBackCents(payment),
      });
    }

    // ── 3. Idempotency lock ───────────────────────────────────────────────────
    const acquired = await acquireIdempotencyLock(molliePaymentId, status);

    if (!acquired) {
      console.log(`[webhook] Already processed | id=${molliePaymentId} | status=${status}`);
      return res.status(200).send('ok');
    }

    // ── 4. Read metadata ──────────────────────────────────────────────────────
    const { paymentRowId, referral_code, partner_code, passId, orderId, kind, product } = payment.metadata || {};

    // LC Order food order — distinct metadata shape (orderId/kind: 'order'),
    // handled on its own path since it has no payments row at all.
    if (kind === 'order' && orderId) {
      await handleOrderWebhook(orderId, status);
      return res.status(200).send('ok');
    }

    // Localgifts gift purchase — shares the `payments` table (product='lg_gift')
    // and the idempotency lock above, but has its own creation/delivery flow.
    if (product === 'lg_gift' && paymentRowId) {
      await handleLgGiftWebhook({ paymentRowId, status, metadata: payment.metadata });
      return res.status(200).send('ok');
    }

    // Review-doc item 6 ("LG Card") — same shared `payments` table/
    // idempotency lock, own creation flow (no gift_instances row).
    if (product === 'lg_card' && paymentRowId) {
      await handleLgCardWebhook({ paymentRowId, status, metadata: payment.metadata });
      return res.status(200).send('ok');
    }

    // Localgifts merchant subscription (Phase 2, TASK 3) — first payment and
    // every recurring annual charge both carry kind: 'lg_subscription'.
    // Never has a paymentRowId (see 121_lg_subscriptions.sql for why LG
    // subscriptions don't reuse the shared `payments` table the way LG
    // gifts do) — must be checked before the `!paymentRowId` fallthrough
    // below, same as the LC-recurring-charge branch right after this one.
    if (payment.metadata?.kind === 'lg_subscription') {
      await handleLgSubscriptionWebhook({ status, metadata: payment.metadata, molliePaymentId, mollie });
      return res.status(200).send('ok');
    }

    // Mollie Subscription-triggered charges have no pre-existing payments row —
    // Mollie copies the subscription's metadata (passId) onto each generated
    // payment instead. Handle these on a separate path.
    if (!paymentRowId && payment.sequenceType === 'recurring' && passId) {
      await handleRecurringCharge(payment, passId);
      return res.status(200).send('ok');
    }

    if (!paymentRowId) {
      console.error('[webhook] No paymentRowId in metadata — cannot process:', molliePaymentId);
      return res.status(200).send('ok');
    }

    // ── 5. Fetch our payments row ─────────────────────────────────────────────
    const paymentRow = await getPaymentRow(paymentRowId);

    if (!paymentRow) {
      console.error('[webhook] Payment row not found for id:', paymentRowId);
      return res.status(200).send('ok');
    }

    // ── 6. Handle each status ─────────────────────────────────────────────────

    if (status === 'paid') {
      await handlePaid({ paymentRow, paymentRowId, referral_code, partner_code });
    } else if (status === 'refunded') {
      await handleRefunded({ paymentRowId });
    } else if (['failed', 'canceled', 'expired'].includes(status)) {
      await updatePaymentStatus(paymentRowId, status);
      console.log(`[webhook] Payment ${status} | paymentRowId=${paymentRowId}`);
      notifyPaymentNotPaid(paymentRow, status);
    } else {
      // Statuses like 'open', 'pending', 'authorized' — log and do nothing
      console.log(`[webhook] Unhandled status "${status}" — no action taken`);
    }

    // ── 7. Always 200 ────────────────────────────────────────────────────────
    return res.status(200).send('ok');

  } catch (err) {
    // ── 8. Catch-all — log server side, still return 200 ──────────────────────
    // Pre-launch QA fix (point 50, "Monitoring") — this is the EXACT blind
    // spot docs/KNOWN_ISSUES.md #33 describes: a genuinely-paid Mollie
    // payment whose post-payment processing throws here previously vanished
    // with nothing but a console line (Mollie never retries once 200 is
    // returned, per this file's own rule 1). Capturing it here doesn't
    // close #33's own root gap (no recovery/retry mechanism yet — that's a
    // real follow-up task), but it stops the failure from being invisible.
    captureCriticalFailure(FAILURE_CATEGORY.WEBHOOK, 'Unexpected error processing Mollie webhook (200 still returned, per Mollie retry policy)', {
      molliePaymentId: req.body?.id, error: err.message, stack: err.stack,
    });
    return res.status(200).send('ok');
  }
}

// ─── Status handlers ──────────────────────────────────────────────────────────

/**
 * Handles a 'paid' webhook event:
 *   - Creates the pass row
 *   - Updates the payment row
 *   - Attributes referral (silent on error)
 *   - Sends confirmation email (silent on error)
 */
async function handlePaid({ paymentRow, paymentRowId, referral_code, partner_code }) {
  // Insert passes row
  const newPass = await insertPass(paymentRow);

  // Update payments row: status=paid, link pass
  await updatePaymentPaid(paymentRowId, newPass.id);

  console.log(
    `[webhook] Pass created | pass_id=${newPass.pass_id} | type=${paymentRow.pass_type} | expires=${newPass.expiration_date}`
  );

  // Subscription pass types: the first month was a one-off "first" payment —
  // now start the Mollie Subscription that drives the remaining 11 months.
  // Awaited (not fire-and-forget) but non-fatal on error — see service fn.
  if (paymentRow.sequence_type === 'first' && SUBSCRIPTION_PASS_TYPES.includes(paymentRow.pass_type)) {
    await createSubscriptionForPass({
      passId:           newPass.id,
      mollieCustomerId: paymentRow.mollie_customer_id,
      passType:         paymentRow.pass_type,
    });
  }

  // Link pass to customer account if one exists for this email (fire-and-forget)
  linkPassToCustomer(newPass.id, paymentRow.customer_email, {
    passType:       paymentRow.pass_type,
    expirationDate: newPass.expiration_date,
    paymentRowId,
  });

  // User referral attribution (fire-and-forget, never blocks)
  applyUserReferral({
    referralCode:   referral_code,
    newPassId:      newPass.id,
    paymentId:      paymentRowId,
    buyerEmail:     paymentRow.customer_email,
    originalAmount: paymentRow.original_amount ?? (paymentRow.amount_cents / 100),
  });

  // Partner attribution — only if no customer referral_code was present
  if (!referral_code && partner_code) {
    applyPartnerReferral({
      partnerCode:    partner_code,
      newPassId:      newPass.id,
      paymentId:      paymentRowId,
      passType:       paymentRow.pass_type,
      originalAmount: paymentRow.original_amount ?? (paymentRow.amount_cents / 100),
    });
  }

  // Confirmation email (fire-and-forget, never blocks)
  sendPassConfirmationEmail({
    to:              paymentRow.customer_email,
    name:            paymentRow.customer_name,
    pass_id:         newPass.pass_id,
    secure_token:    newPass.secure_token,
    pass_type:       paymentRow.pass_type,
    expiration_date: newPass.expiration_date,
    locale:          paymentRow.locale ?? 'nl',
  }).then(() => {
    console.log(`[webhook] Confirmation email sent to ${paymentRow.customer_email}`);
  }).catch((err) => {
    console.error(`[webhook] Email failed (non-fatal) for ${paymentRow.customer_email}:`, err.message);
  });
}

/**
 * Handles a Mollie Subscription-triggered recurring charge for a subscription
 * pass (currently only 1year). There is no pre-existing payments row for
 * these — Mollie copies the subscription's metadata (passId) onto each
 * generated payment instead.
 *
 *   - 'paid'                          → extend pass expiration by 1 month
 *   - 'failed'/'canceled'/'expired'   → invalidate the pass and cancel the
 *                                        Mollie subscription (no more retries)
 *
 * Always inserts a payments row for the charge, for invoicing/audit parity
 * with one-off payments.
 */
async function handleRecurringCharge(payment, passId) {
  const pass = await getPassForRecurringPayment(passId);

  if (!pass) {
    console.error('[webhook] Recurring charge for unknown pass:', passId);
    return;
  }

  await insertRecurringPaymentRow({ pass, molliePayment: payment, customerEmail: pass.customer_email });

  if (payment.status === 'paid') {
    await extendPassExpiration(pass.id, pass.expiration_date);
    console.log(`[webhook] Recurring charge paid | pass=${pass.id} | payment=${payment.id}`);
    return;
  }

  if (['failed', 'canceled', 'expired'].includes(payment.status)) {
    await invalidateRecurringPass({
      passId:               pass.id,
      mollieCustomerId:     pass.mollie_customer_id,
      mollieSubscriptionId: pass.mollie_subscription_id,
    });
    console.log(`[webhook] Recurring charge ${payment.status} — pass invalidated | pass=${pass.id}`);

    if (pass.customer_email) {
      notifyPaymentNotPaid(
        { customer_email: pass.customer_email, pass_type: pass.pass_type },
        payment.status
      );
    }
    return;
  }

  console.log(`[webhook] Recurring charge unhandled status "${payment.status}" | pass=${pass.id}`);
}

/**
 * Handles a webhook event for an LC Order food order (metadata.kind === 'order'):
 *   - 'paid'                        → order → placed, source cart → converted
 *   - 'failed'/'canceled'/'expired' → order → payment_failed, cart left as-is
 *   - 'refunded'                    → no DB action — the order was already
 *                                      moved to 'declined' synchronously by
 *                                      transitionOrderStatus() when the
 *                                      refund was requested; this webhook is
 *                                      just Mollie's async confirmation
 * Any other status is logged only, matching the pass-purchase behavior.
 */
async function handleOrderWebhook(orderId, status) {
  const order = await getOrderRow(orderId);

  if (!order) {
    console.error('[webhook] Order not found for id:', orderId);
    return;
  }

  if (status === 'paid') {
    await markOrderPlaced(orderId, order.cart_id);
    notifyOrderPlaced(orderId); // fire-and-forget, never blocks the webhook response
    maybeAutoAcceptDineInOrder(orderId); // fire-and-forget — dine-in only, no-op otherwise
    console.log(`[webhook] Order placed | orderId=${orderId}`);
  } else if (['failed', 'canceled', 'expired'].includes(status)) {
    await markOrderPaymentFailed(orderId);
    console.log(`[webhook] Order payment ${status} | orderId=${orderId}`);
  } else if (status === 'refunded') {
    console.log(`[webhook] Order refund confirmed by Mollie | orderId=${orderId}`);
  } else {
    console.log(`[webhook] Unhandled order status "${status}" | orderId=${orderId}`);
  }
}

/**
 * Handles a 'refunded' webhook event:
 *   - Invalidates the linked pass
 *   - Updates the payment status
 */
async function handleRefunded({ paymentRowId }) {
  await invalidatePassByPayment(paymentRowId);
  await updatePaymentStatus(paymentRowId, 'refunded');
  console.log(`[webhook] Refund processed | paymentRowId=${paymentRowId}`);
}
