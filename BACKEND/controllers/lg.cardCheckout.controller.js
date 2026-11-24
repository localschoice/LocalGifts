/**
 * controllers/lg.cardCheckout.controller.js
 *
 * Review-doc item 6 ("LG Card") — the purchase flow for the platform-wide
 * stored-value card. Deliberately mirrors lg.checkout.controller.js's
 * proven CheckoutIntent → pay → Mollie → status-poll shape (same real race-
 * condition/idempotency fixes that file's own history shows were hard-won)
 * rather than branching inline inside that already-hardened file — see
 * lg.checkout.service.js's own doc comments for the shared, generalized
 * functions this reuses (createCheckoutIntent/updateCheckoutIntent/
 * markIntentPendingPayment/reopenIntentAfterFailedPayment/getCheckoutIntent/
 * createPendingGiftPayment all now accept a card denomination as the
 * alternative to a gift).
 *
 *   POST   /api/lg/cards/checkout/intent           → createCardCheckoutIntent
 *   PATCH  /api/lg/cards/checkout/intent/:id       → updateCardCheckoutIntent
 *   GET    /api/lg/cards/checkout/intent/:id       → getCardCheckoutIntent
 *   POST   /api/lg/cards/checkout/intent/:id/pay   → payCardCheckoutIntent
 *   GET    /api/lg/cards/checkout/:payment_id/status → cardCheckoutStatus
 */

import mollieClient from '../lib/mollie.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';
import {
  createCheckoutIntent as createCheckoutIntentRow,
  updateCheckoutIntent as updateCheckoutIntentRow,
  getCheckoutIntent as getCheckoutIntentRow,
  markIntentPendingPayment,
  reopenIntentAfterFailedPayment,
  createPendingGiftPayment,
  updateGiftPaymentMollieId,
} from '../services/lg.checkout.service.js';
import { getPurchasableDenomination, getCardPaymentRow, getLgCardRevealForPayment } from '../services/lg.card.service.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Shared validation — identical rules to lg.checkout.controller.js's own (same personalise shape). */
function validatePersonaliseBody(body) {
  const { is_gift, recipient_email, delivery_mode, scheduled_at } = body;

  if (is_gift) {
    if (recipient_email && !EMAIL_RE.test(recipient_email)) {
      return 'A valid recipient_email is required when provided';
    }
    if (!['now', 'scheduled'].includes(delivery_mode)) {
      return "delivery_mode must be 'now' or 'scheduled' when is_gift is true";
    }
    if (delivery_mode === 'scheduled' && scheduled_at) {
      if (isNaN(Date.parse(scheduled_at))) {
        return 'scheduled_at must be a valid ISO 8601 timestamp';
      }
      if (new Date(scheduled_at) < new Date()) {
        return 'scheduled_at must be in the future';
      }
    }
  }

  return null;
}

function serializeIntent(intent) {
  return {
    intent_id: intent.id,
    status: intent.status,
    value_cents: intent.lg_card_value_cents,
    buyer_email: intent.buyer_email,
    is_gift: intent.is_gift,
    recipient_name: intent.recipient_name,
    recipient_email: intent.recipient_email,
    personal_message: intent.personal_message,
    video_message_url: intent.video_message_url,
    delivery_mode: intent.delivery_mode,
    scheduled_at: intent.scheduled_at,
    locale: intent.locale,
    amount_cents: intent.amount_cents,
    currency: intent.currency,
  };
}

/** POST /api/lg/cards/checkout/intent */
export async function createCardCheckoutIntent(req, res) {
  const { value_cents, buyer_email, buyer_name, locale = 'nl' } = req.body;

  if (!value_cents) return res.status(400).json({ error: 'value_cents is required' });
  if (buyer_email && !EMAIL_RE.test(buyer_email)) {
    return res.status(400).json({ error: 'buyer_email must be a valid email address' });
  }

  const validationError = validatePersonaliseBody(req.body);
  if (validationError) return res.status(400).json({ error: validationError });

  const denomination = await getPurchasableDenomination(value_cents);
  if (!denomination) return res.status(404).json({ error: 'This card value is not available' });

  const safeLocale = ['nl', 'en'].includes(locale) ? locale : 'nl';

  try {
    const intent = await createCheckoutIntentRow({
      cardDenomination: denomination,
      buyerEmail: buyer_email ? buyer_email.trim().toLowerCase() : null,
      buyerName: buyer_name,
      buyerProfileId: req.customer?.customerId ?? null,
      isGift: !!req.body.is_gift,
      recipientName: req.body.recipient_name,
      recipientEmail: req.body.recipient_email?.trim().toLowerCase(),
      personalMessage: req.body.personal_message,
      videoMessageUrl: req.body.video_message_url ?? null,
      deliveryMode: req.body.delivery_mode ?? 'now',
      scheduledAt: req.body.scheduled_at,
      locale: safeLocale,
    });
    return res.status(201).json(serializeIntent(intent));
  } catch (err) {
    console.error('[lg.cardCheckout] createCardCheckoutIntent error:', err);
    return res.status(500).json({ error: 'Could not start checkout' });
  }
}

/** PATCH /api/lg/cards/checkout/intent/:intent_id */
export async function updateCardCheckoutIntent(req, res) {
  const { intent_id } = req.params;
  const { value_cents, locale, buyer_email, buyer_name } = req.body;

  if (!value_cents) return res.status(400).json({ error: 'value_cents is required' });
  if (buyer_email !== undefined && buyer_email !== null && !EMAIL_RE.test(buyer_email)) {
    return res.status(400).json({ error: 'buyer_email must be a valid email address' });
  }

  const validationError = validatePersonaliseBody(req.body);
  if (validationError) return res.status(400).json({ error: validationError });

  const denomination = await getPurchasableDenomination(value_cents);
  if (!denomination) return res.status(404).json({ error: 'This card value is not available' });

  try {
    const { intent, error } = await updateCheckoutIntentRow(intent_id, null, {
      cardDenomination: denomination,
      isGift: !!req.body.is_gift,
      recipientName: req.body.recipient_name,
      recipientEmail: req.body.recipient_email?.trim().toLowerCase(),
      personalMessage: req.body.personal_message,
      videoMessageUrl: req.body.video_message_url !== undefined ? req.body.video_message_url : undefined,
      deliveryMode: req.body.delivery_mode ?? 'now',
      scheduledAt: req.body.scheduled_at,
      locale,
      buyerEmail: buyer_email !== undefined ? (buyer_email ? buyer_email.trim().toLowerCase() : null) : undefined,
      buyerName: buyer_name !== undefined ? (buyer_name ? buyer_name.trim() : null) : undefined,
    });

    if (error === 'not_found') return res.status(404).json({ error: 'Checkout intent not found' });
    if (error === 'not_editable') {
      return res.status(409).json({ error: 'This checkout can no longer be edited — a payment has already been started for it' });
    }
    return res.status(200).json(serializeIntent(intent));
  } catch (err) {
    console.error('[lg.cardCheckout] updateCardCheckoutIntent error:', err);
    return res.status(500).json({ error: 'Could not update checkout', details: err.message });
  }
}

/** GET /api/lg/cards/checkout/intent/:intent_id */
export async function getCardCheckoutIntent(req, res) {
  const intent = await getCheckoutIntentRow(req.params.intent_id);
  if (!intent || !intent.lg_card_value_cents) return res.status(404).json({ error: 'Checkout intent not found' });
  return res.status(200).json(serializeIntent(intent));
}

/**
 * POST /api/lg/cards/checkout/intent/:intent_id/pay
 * Mirrors lg.checkout.controller.js:payCheckoutIntent's structure exactly
 * (idempotency, pending-payment reuse, Mollie create) — see that file's own
 * doc comment for why each of these steps exists.
 */
export async function payCardCheckoutIntent(req, res) {
  const { intent_id } = req.params;

  try {
    const intent = await getCheckoutIntentRow(intent_id);
    if (!intent || !intent.lg_card_value_cents) return sendIdempotent(req, res, 404, { error: 'Checkout intent not found' });

    if (intent.status === 'paid') {
      return sendIdempotent(req, res, 200, { status: 'paid', payment_id: intent.payment_id, intent_id: intent.id, already_paid: true });
    }

    const denomination = await getPurchasableDenomination(intent.lg_card_value_cents);
    if (!denomination) {
      return sendIdempotent(req, res, 404, { error: 'This card value is no longer available' });
    }

    if (intent.is_gift && intent.delivery_mode === 'scheduled') {
      if (!intent.scheduled_at || new Date(intent.scheduled_at) < new Date()) {
        return sendIdempotent(req, res, 400, {
          error: 'scheduled_at_lapsed',
          message: 'The scheduled delivery time has passed — please choose a new time before paying.',
        });
      }
    }

    if (intent.is_gift && (!intent.recipient_email || !EMAIL_RE.test(intent.recipient_email))) {
      return sendIdempotent(req, res, 400, {
        error: 'recipient_email_required',
        message: 'A valid recipient email is required before payment can be completed.',
      });
    }

    if (!intent.buyer_email || !EMAIL_RE.test(intent.buyer_email)) {
      return sendIdempotent(req, res, 400, {
        error: 'buyer_email_required',
        message: 'A valid email address is required before payment can be completed.',
      });
    }

    if (intent.status === 'pending_payment') {
      const existingPaymentRow = await getCardPaymentRow(intent.payment_id);
      if (existingPaymentRow?.status === 'pending' && !existingPaymentRow.mollie_payment_id?.startsWith('pending_')) {
        try {
          const molliePayment = await mollieClient.payments.get(existingPaymentRow.mollie_payment_id);
          if (molliePayment.status === 'open' || molliePayment.status === 'pending') {
            const checkoutUrl = molliePayment._links.checkout?.href;
            if (checkoutUrl) {
              return sendIdempotent(req, res, 200, { checkoutUrl, payment_id: intent.payment_id, intent_id: intent.id });
            }
          }
        } catch (mollieErr) {
          console.error('[lg.cardCheckout] payCardCheckoutIntent: failed to re-fetch existing Mollie payment, will start a new attempt:', mollieErr.message);
        }
      }
      await reopenIntentAfterFailedPayment(intent_id);
    }

    const amountValue = (denomination.price_cents / 100).toFixed(2);
    const title = intent.locale === 'en' ? `LocalGifts Card €${denomination.value_cents / 100}` : `LocalGifts Kaart €${denomination.value_cents / 100}`;

    const paymentRowId = await createPendingGiftPayment({
      checkoutIntentId: intent.id,
      buyer_email: intent.buyer_email,
      buyer_name: intent.buyer_name,
      price_cents: denomination.price_cents,
      locale: intent.locale,
      product: 'lg_card',
    });

    const claimed = await markIntentPendingPayment(intent.id, paymentRowId);
    if (!claimed) {
      const winning = await getCheckoutIntentRow(intent.id);
      return sendIdempotent(req, res, 409, {
        error: 'payment_already_in_progress',
        message: 'A payment for this checkout was already started by another request.',
        intent_id: winning.id,
        payment_id: winning.payment_id,
      });
    }

    let molliePayment;
    try {
      molliePayment = await mollieClient.payments.create({
        amount: { currency: 'EUR', value: amountValue },
        description: title,
        // Real bug, direct user report: this pointed at the GIFT
        // confirmation page (/checkout/thank-you), which polls
        // GET /api/lg/checkout/:payment_id/status — a product='lg_gift'-
        // scoped lookup that never resolves for a card payment, so the
        // buyer was stuck on "Processing payment" forever despite the
        // purchase having actually succeeded.
        redirectUrl: `${process.env.LG_FRONTEND_URL}/cards/thank-you?payment_id=${paymentRowId}`,
        webhookUrl:  `${process.env.WEBHOOK_URL}/api/webhook/mollie`,
        metadata: {
          paymentRowId,
          intentId: intent.id,
          product: 'lg_card',
        },
      });
    } catch (mollieErr) {
      console.error('[lg.cardCheckout] Mollie payment creation failed:', mollieErr);
      await reopenIntentAfterFailedPayment(intent.id);
      return sendIdempotent(req, res, 500, { error: 'Payment initiation failed' });
    }

    await updateGiftPaymentMollieId(paymentRowId, molliePayment.id);

    const checkoutUrl = molliePayment._links.checkout?.href;
    if (!checkoutUrl) {
      console.error('[lg.cardCheckout] Mollie returned no checkout URL:', { id: molliePayment.id, status: molliePayment.status });
      return sendIdempotent(req, res, 500, { error: 'Payment initiation failed' });
    }

    return sendIdempotent(req, res, 200, { checkoutUrl, payment_id: paymentRowId, intent_id: intent.id });
  } catch (err) {
    console.error('[lg.cardCheckout] payCardCheckoutIntent unexpected error:', err);
    await releaseIdempotent(req);
    return res.status(500).json({ error: 'Payment initiation failed' });
  }
}

/** GET /api/lg/cards/checkout/:payment_id/status */
export async function cardCheckoutStatus(req, res) {
  const { payment_id } = req.params;

  const payment = await getCardPaymentRow(payment_id);
  if (!payment) {
    return res.status(404).json({ error: 'Payment not found' });
  }

  if (payment.status !== 'paid') {
    const intent = payment.checkout_intent_id ? await getCheckoutIntentRow(payment.checkout_intent_id) : null;
    return res.status(200).json({
      status: payment.status,
      value_cents: intent?.lg_card_value_cents ?? null,
      is_gift: intent?.is_gift ?? false,
      recipient_name: intent?.recipient_name ?? null,
      recipient_email: intent?.recipient_email ?? null,
      delivery_mode: intent?.delivery_mode ?? null,
      scheduled_at: intent?.scheduled_at ?? null,
    });
  }

  const reveal = await getLgCardRevealForPayment(payment_id);
  return res.status(200).json({
    status: payment.status,
    // Review #21 - same rule as lg.checkout.controller.js: a card bought as a
    // gift for someone else must not expose the recipient's link/code to the sender.
    secure_token: reveal && reveal.is_gift === false ? (reveal.secure_token ?? null) : null,
    gift_id_public: reveal && reveal.is_gift === false ? (reveal.gift_id_public ?? null) : null,
    value_cents: reveal?.value_cents ?? null,
    is_gift: reveal?.is_gift ?? false,
    recipient_name: reveal?.recipient_name ?? null,
    recipient_email: reveal?.recipient_email ?? null,
    delivery_mode: reveal?.delivery_mode ?? null,
    scheduled_at: reveal?.scheduled_at ?? null,
    price_paid_cents: reveal?.price_paid_cents ?? null,
    reference: reveal?.reference ?? null,
  });
}
