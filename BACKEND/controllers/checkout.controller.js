/**
 * controllers/checkout.controller.js
 *
 * Handles POST /api/checkout — the public pass purchase endpoint.
 *
 * Flow:
 *   1. Validate inputs
 *   2. Determine base price from env vars
 *   3. Apply referral discount (user 10% / vendor 15% / none 0%)
 *   4. Insert pending payments row (with pricing breakdown)
 *   5. Create Mollie payment for the discounted final amount
 *   6. Update payments row with real Mollie id
 *   7. Optionally upsert customer (if password provided)
 *   8. Return checkout URL
 *
 * No auth required — this is the start of the purchase funnel.
 * Never expose internal errors or stack traces to the client.
 */

import mollieClient from '../lib/mollie.js';
import {
  createPendingPayment,
  updatePaymentMollieId,
  upsertCustomer,
} from '../services/checkout.service.js';
import { calcUserReferral, calcVendorReferral, calcNoReferral } from '../utils/referralCalculator.js';
import { REFERRER_TYPE } from '../constants/referral.js';
import {
  VALID_PASS_TYPES,
  SUBSCRIPTION_PASS_TYPES,
  getBasePriceInCents,
  getMonthlyBillingCents,
} from '../constants/passes.js';
import supabaseAdmin from '../config/supabaseAdmin.js';

// ─── Validation ───────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateBody(body) {
  const { name, email, pass_type, terms_accepted_at, billing_option } = body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return 'name is required';
  }
  if (!email || !EMAIL_RE.test(email)) {
    return 'A valid email address is required';
  }
  if (!pass_type) {
    return 'pass_type is required';
  }
  if (!VALID_PASS_TYPES.includes(pass_type)) {
    return `pass_type must be one of: ${VALID_PASS_TYPES.join(', ')}`;
  }
  if (
    SUBSCRIPTION_PASS_TYPES.includes(pass_type) &&
    billing_option !== undefined &&
    !['full', 'monthly'].includes(billing_option)
  ) {
    return "billing_option must be 'full' or 'monthly'";
  }
  if (!terms_accepted_at || !terms_accepted_at.trim()) {
    return 'terms_accepted_at is required (ISO 8601 timestamp)';
  }
  if (isNaN(Date.parse(terms_accepted_at))) {
    return 'terms_accepted_at must be a valid ISO 8601 timestamp';
  }
  return null;
}

// ─── Controller ───────────────────────────────────────────────────────────────

/**
 * POST /api/checkout
 */
export async function checkout(req, res) {
  // ── 1. Validate ───────────────────────────────────────────────────────────
  const validationError = validateBody(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const {
    name,
    email,
    pass_type,
    terms_accepted_at,
    password,       // optional — triggers customer upsert
    referral_code,  // optional — pass_id of the referring pass (customer referral)
    partner_code,   // optional — referral_code of a partner (partner referral)
    locale = 'nl',  // optional — email language, defaults to Dutch
    billing_option = 'monthly', // 'full' | 'monthly' — only meaningful for subscription pass types (1year)
  } = req.body;

  const safeLocale = ['nl', 'en'].includes(locale) ? locale : 'nl';

  // ── 2. Determine base price ───────────────────────────────────────────────
  // Subscription pass types (1year) can be paid in full upfront (one-off, full
  // year active immediately) or billed monthly (only the first month is
  // charged here; Mollie triggers the remaining 11 months itself).
  const isSubscription = SUBSCRIPTION_PASS_TYPES.includes(pass_type) && billing_option === 'monthly';
  const baseCents      = isSubscription ? getMonthlyBillingCents(pass_type) : getBasePriceInCents(pass_type);
  const originalAmount = baseCents / 100; // work in euros for the calculator

  // ── 3. Apply referral discount ────────────────────────────────────────────
  // Customer referral takes priority — partner_code is ignored when referral_code is set.
  let pricing;
  let referrerType;

  if (referral_code) {
    pricing      = calcUserReferral(originalAmount);
    referrerType = REFERRER_TYPE.USER;
  } else if (partner_code) {
    pricing      = calcVendorReferral(originalAmount, pass_type);
    referrerType = REFERRER_TYPE.VENDOR;
  } else {
    pricing      = calcNoReferral(originalAmount);
    referrerType = REFERRER_TYPE.NONE;
  }

  const finalCents   = Math.round(pricing.finalAmount * 100);
  const amountValue  = pricing.finalAmount.toFixed(2);

  const discountCode = referral_code || partner_code || null;
  const codeType      = referral_code ? 'referral' : (partner_code ? 'partner' : null);
  const discountPercent = pricing.visitorDiscountPct != null
    ? Math.round(pricing.visitorDiscountPct * 100)
    : null;

  let paymentRowId;

  try {
    // ── 3b. For subscription pass types, create the Mollie customer first ───
    // (needed to attach sequenceType: 'first' to the initial payment, and to
    // create the recurring Subscription once this first payment is paid)
    let mollieCustomerId = null;
    if (isSubscription) {
      try {
        const mollieCustomer = await mollieClient.customers.create({ name, email });
        mollieCustomerId = mollieCustomer.id;
      } catch (mollieErr) {
        console.error('[checkout] Mollie customer creation failed:', mollieErr);
        return res.status(500).json({ error: 'Payment initiation failed' });
      }
    }

    // ── 4. Insert pending payments row ──────────────────────────────────────
    paymentRowId = await createPendingPayment({
      customer_email:    email,
      customer_name:     name,
      pass_type,
      terms_accepted_at,
      amount_cents:      finalCents,
      original_amount:   pricing.originalAmount,
      discount_amount:   pricing.discountAmount,
      final_amount:      pricing.finalAmount,
      referrer_type:     referrerType,
      discount_percent:  discountPercent,
      discount_code:     discountCode,
      code_type:         codeType,
      locale:            safeLocale,
      sequence_type:     isSubscription ? 'first' : 'oneoff',
      mollie_customer_id: mollieCustomerId,
    });

    // ── 5. Create Mollie payment ────────────────────────────────────────────
    let molliePayment;
    try {
      molliePayment = await mollieClient.payments.create({
        amount: {
          currency: 'EUR',
          value:    amountValue,
        },
        ...(isSubscription
          ? { customerId: mollieCustomerId, sequenceType: 'first' }
          : {}),
        description: isSubscription
          ? `Locals Choice — ${pass_type} pass (month 1/12)`
          : `Locals Choice — ${pass_type} pass`,
        redirectUrl: `${process.env.FRONTEND_URL}/thank-you?amount=${amountValue}&type=${pass_type}`,
        webhookUrl:  `${process.env.WEBHOOK_URL}/api/webhook/mollie`,
        metadata: {
          paymentRowId,
          pass_type,
          referral_code: referral_code || null,
          partner_code:  referral_code ? null : (partner_code || null),
          referrer_type: referrerType,
        },
      });
    } catch (mollieErr) {
      console.error('[checkout] Mollie payment creation failed:', mollieErr);
      return res.status(500).json({ error: 'Payment initiation failed' });
    }

    // ── 6. Update payments row with real Mollie id ──────────────────────────
    await updatePaymentMollieId(paymentRowId, molliePayment.id);

    // ── 7. Optional customer upsert ──────────────────────────────────────────
    if (password && typeof password === 'string' && password.length >= 1) {
      try {
        await upsertCustomer({ email, name, password });
      } catch (customerErr) {
        console.error('[checkout] Customer upsert failed (non-fatal):', customerErr.message);
      }
    }

    // ── 8. Return checkout URL ───────────────────────────────────────────────
    const checkoutUrl = molliePayment._links.checkout?.href;

    if (!checkoutUrl) {
      console.error('[checkout] Mollie returned no checkout URL:', molliePayment);
      return res.status(500).json({ error: 'Payment initiation failed' });
    }

    return res.status(200).json({ checkoutUrl });

  } catch (err) {
    console.error('[checkout] Unexpected error:', err);
    return res.status(500).json({ error: 'Payment initiation failed' });
  }
}

// ─── Preview ──────────────────────────────────────────────────────────────────

/**
 * GET /api/checkout/preview
 *
 * Validates a referral or partner code for a given pass type and returns the
 * discounted price. No payment is created. Always returns 200.
 */
export async function checkoutPreview(req, res) {
  const { code, pass_type, billing_option = 'monthly' } = req.query;

  if (!code || !pass_type) {
    return res.status(200).json({ valid: false, error: 'Code not found' });
  }

  if (!VALID_PASS_TYPES.includes(pass_type)) {
    return res.status(200).json({ valid: false, error: 'Code not found' });
  }

  // For the annual pass, the discount previewed must match what checkout will
  // actually charge: the €6 first month for 'monthly', or the full €72 for 'full'.
  const isSubscription = SUBSCRIPTION_PASS_TYPES.includes(pass_type) && billing_option === 'monthly';
  const baseCents = isSubscription ? getMonthlyBillingCents(pass_type) : getBasePriceInCents(pass_type);
  const originalAmount = baseCents / 100;

  // Distinguish by code length: 12-char = customer referral, 10-char = partner
  const isReferral = code.length === 12;
  const isPartner  = code.length === 10;

  if (!isReferral && !isPartner) {
    return res.status(200).json({ valid: false, error: 'Code not found' });
  }

  try {
    if (isReferral) {
      const { data: pass } = await supabaseAdmin
        .from('passes')
        .select('pass_id')
        .eq('pass_id', code)
        .maybeSingle();

      if (!pass) {
        return res.status(200).json({ valid: false, error: 'Code not found' });
      }

      const pricing = calcUserReferral(originalAmount);
      return res.status(200).json({
        valid: true,
        code_type: 'referral',
        discount_percent: Math.round(pricing.visitorDiscountPct * 100),
        original_price_cents: baseCents,
        discounted_price_cents: Math.round(pricing.finalAmount * 100),
      });
    }

    // Partner code
    const { data: partner } = await supabaseAdmin
      .from('partners')
      .select('id, active')
      .eq('referral_code', code)
      .maybeSingle();

    if (!partner) {
      return res.status(200).json({ valid: false, error: 'Code not found' });
    }
    if (!partner.active) {
      return res.status(200).json({ valid: false, error: 'Partner inactive' });
    }

    const pricing = calcVendorReferral(originalAmount, pass_type);
    return res.status(200).json({
      valid: true,
      code_type: 'partner',
      discount_percent: Math.round(pricing.visitorDiscountPct * 100),
      original_price_cents: baseCents,
      discounted_price_cents: Math.round(pricing.finalAmount * 100),
    });

  } catch (err) {
    console.error('[checkoutPreview] Unexpected error:', err);
    return res.status(200).json({ valid: false, error: 'Code not found' });
  }
}
