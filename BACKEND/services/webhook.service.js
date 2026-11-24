/**
 * services/webhook.service.js
 *
 * Database operations for the Mollie webhook handler — Locals Choice passes,
 * subscriptions, and referral attribution, plus the generic payments-row
 * helpers (updatePaymentStatus, getPaymentRow) shared with LG's webhook path.
 * Localgifts-specific logic (gift_instances creation/delivery) lives in
 * services/lg.webhook.service.js — see BACKEND/LG_BACKEND_ASSESSMENT.md.
 *
 * Exports:
 *   acquireIdempotencyLock()    — INSERT ON CONFLICT DO NOTHING, returns bool
 *   getPaymentRow()             — fetch payments row by internal uuid
 *   insertPass()                — create the passes row on 'paid'
 *   updatePaymentPaid()         — link pass + mark payment paid
 *   updatePaymentStatus()       — mark payment failed/canceled/expired/refunded
 *   invalidatePassByPayment()   — set pass status='invalid' and rewards status='Invalid' on refund
 *   applyUserReferral()         — attribute user referral reward (silent on error)
 *   applyPartnerReferral()      — attribute partner referral attribution (silent on error)
 *   linkPassToCustomer()        — link pass to customer account (silent on error)
 */

import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { addDays, addMonths } from 'date-fns';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { REFERRER_TYPE, REWARD_STATUS } from '../constants/referral.js';
import { calcUserReferral, calcVendorReferral } from '../utils/referralCalculator.js';
import mollieClient from '../lib/mollie.js';
import {
  getBasePriceInCents,
  getMonthlyBillingCents,
  PASS_TYPE_LABELS,
  SUBSCRIPTION_PASS_TYPES,
} from '../constants/passes.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';

const TIMEZONE = 'Europe/Amsterdam';

const PASS_TYPE_META = {
  '3days':   { name: '3 Days Pass',   description: 'Valid for 3 days at all participating businesses.'   },
  '3weeks':  { name: '3 Weeks Pass',  description: 'Valid for 3 weeks at all participating businesses.'  },
  '3months': { name: '3 Months Pass', description: 'Valid for 3 months at all participating businesses.' },
  '1year':   { name: '1 Year Pass',   description: 'Valid for 1 year at all participating businesses.'   },
};

// ─── Idempotency ──────────────────────────────────────────────────────────────

/**
 * Attempts to INSERT a row into webhook_events.
 * Returns true  → row inserted   → this webhook call should be processed.
 * Returns false → conflict       → already processed → return 200 immediately.
 */
export async function acquireIdempotencyLock(molliePaymentId, eventType) {
  const { data, error } = await supabaseAdmin
    .from('webhook_events')
    .upsert(
      { mollie_payment_id: molliePaymentId, event_type: eventType },
      { onConflict: 'mollie_payment_id,event_type', ignoreDuplicates: true }
    )
    .select('id');

  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

// ─── Payments ─────────────────────────────────────────────────────────────────

/**
 * Fetches the payments row by internal uuid.
 */
export async function getPaymentRow(paymentRowId) {
  const { data, error } = await supabaseAdmin
    .from('payments')
    .select('id, customer_email, customer_name, pass_type, terms_accepted_at, amount_cents, original_amount, discount_amount, final_amount, referrer_type, status, locale, sequence_type, mollie_customer_id')
    .eq('id', paymentRowId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Updates the payments row after a successful pass creation.
 * Generates the invoice_number here — guarded upstream by the webhook_events
 * idempotency lock, so this only ever runs once per payment.
 */
export async function updatePaymentPaid(paymentRowId, passUuid) {
  const { data: invoiceNumber, error: invoiceErr } = await supabaseAdmin.rpc('generate_invoice_number');
  if (invoiceErr) throw invoiceErr;

  const now = new Date().toISOString();

  const { error } = await supabaseAdmin
    .from('payments')
    .update({
      status:         'paid',
      pass_id:        passUuid,
      invoice_number: invoiceNumber,
      paid_at:        now,
      processed_at:   now,
    })
    .eq('id', paymentRowId);

  if (error) throw error;
}

/**
 * Updates payment status for non-paid outcomes (failed, canceled, expired, refunded).
 */
export async function updatePaymentStatus(paymentRowId, status) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status, processed_at: new Date().toISOString() })
    .eq('id', paymentRowId);

  if (error) throw error;
}

/**
 * Looks up the profiles.id for a given email, if a registered account exists.
 * Returns null for guest checkouts with no matching account — callers should
 * treat that as "nothing to notify" rather than an error.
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
 * Records a "payment failed/canceled/expired" activity for the buyer, if they
 * have a registered account. Fire-and-forget — never blocks the webhook response.
 */
export async function notifyPaymentNotPaid(paymentRow, status) {
  try {
    const customerId = await findCustomerIdByEmail(paymentRow.customer_email);
    if (!customerId) return;

    const label = PASS_TYPE_LABELS[paymentRow.pass_type] ?? paymentRow.pass_type;

    await createActivity({
      customerId,
      type:        ACTIVITY_TYPE.PASS_PAYMENT_FAILED,
      title:       'Payment unsuccessful',
      description: `${label} — payment ${status}`,
      metadata:    { pass_type: paymentRow.pass_type, status },
    });
  } catch (err) {
    console.error('[webhook] notifyPaymentNotPaid error (silent):', err.message);
  }
}

// ─── Pass creation ────────────────────────────────────────────────────────────

function buildPassDates(pass_type, sequence_type) {
  const nowUtc       = new Date();
  const nowAmsterdam = toZonedTime(nowUtc, TIMEZONE);

  let expiryAmsterdam;
  switch (pass_type) {
    case '3days':   expiryAmsterdam = addDays(nowAmsterdam, 3);   break;
    case '3weeks':  expiryAmsterdam = addDays(nowAmsterdam, 21);  break;
    case '3months': expiryAmsterdam = addMonths(nowAmsterdam, 3);  break;
    case '1year':
      // 'first' = monthly subscription — validity extends 1 month at a time
      // as each charge succeeds. 'oneoff' = paid in full upfront — full year
      // active immediately, no subscription involved.
      expiryAmsterdam = addMonths(nowAmsterdam, sequence_type === 'first' ? 1 : 12);
      break;
    default: throw new Error(`Unknown pass_type: ${pass_type}`);
  }

  const activationUtc = fromZonedTime(nowAmsterdam, TIMEZONE);
  const expiryUtc     = fromZonedTime(expiryAmsterdam, TIMEZONE);

  return {
    activation_date: activationUtc.toISOString(),
    expiration_date: expiryUtc.toISOString(),
  };
}

export async function insertPass(paymentRow) {
  const pass_id       = nanoid(12);
  const secure_token  = crypto.randomBytes(32).toString('hex');
  const referral_link = `${process.env.APP_URL}/ref/${pass_id}`;

  const { activation_date, expiration_date } = buildPassDates(paymentRow.pass_type, paymentRow.sequence_type);
  const { name, description } = PASS_TYPE_META[paymentRow.pass_type];
  const price_cents = getBasePriceInCents(paymentRow.pass_type);

  const isSubscriptionFirstPayment =
    paymentRow.sequence_type === 'first' && SUBSCRIPTION_PASS_TYPES.includes(paymentRow.pass_type);

  const { data, error } = await supabaseAdmin
    .from('passes')
    .insert({
      pass_id,
      secure_token,
      pass_type:         paymentRow.pass_type,
      name,
      description,
      price_cents,
      customer_name:     paymentRow.customer_name,
      status:            'active',
      activation_date,
      expiration_date,
      terms_accepted_at: paymentRow.terms_accepted_at,
      referral_link,
      ...(isSubscriptionFirstPayment
        ? { mollie_customer_id: paymentRow.mollie_customer_id, is_recurring: true }
        : {}),
    })
    .select('id, pass_id, secure_token, activation_date, expiration_date, referral_link')
    .single();

  if (error) throw error;
  return data;
}

// ─── Subscriptions ─────────────────────────────────────────────────────────────

/**
 * Creates the Mollie Subscription that drives the remaining monthly charges
 * after the first month has been paid as a one-off "first" payment.
 * Non-fatal on error — the pass and first payment must not be lost even if
 * subscription creation fails; logs loudly so it can be handled manually.
 */
export async function createSubscriptionForPass({ passId, mollieCustomerId, passType }) {
  try {
    const monthlyValue = (getMonthlyBillingCents(passType) / 100).toFixed(2);

    const subscription = await mollieClient.customerSubscriptions.create({
      customerId:  mollieCustomerId,
      amount:      { currency: 'EUR', value: monthlyValue },
      interval:    '1 month',
      times:       11, // month 1 already charged as the one-off "first" payment
      description: `Locals Choice — ${passType} pass monthly billing`,
      webhookUrl:  `${process.env.WEBHOOK_URL}/api/webhook/mollie`,
      metadata:    { passId }, // Mollie copies this onto every generated recurring payment
    });

    const { error } = await supabaseAdmin
      .from('passes')
      .update({ mollie_subscription_id: subscription.id })
      .eq('id', passId);

    if (error) throw error;

    console.log(`[webhook] Subscription created | pass=${passId} | subscription=${subscription.id}`);
  } catch (err) {
    console.error(`[webhook] createSubscriptionForPass failed | pass=${passId}:`, err.message);
  }
}

/**
 * Fetches the pass row a recurring Mollie payment belongs to, via the passId
 * copied into the payment's metadata from the subscription. Also pulls the
 * customer's email from the original "first" payment row — passes itself
 * has no customer_email column, only payments does.
 */
export async function getPassForRecurringPayment(passId) {
  const { data: pass, error: passErr } = await supabaseAdmin
    .from('passes')
    .select('id, customer_id, customer_name, pass_type, expiration_date, mollie_customer_id, mollie_subscription_id')
    .eq('id', passId)
    .maybeSingle();

  if (passErr) throw passErr;
  if (!pass) return null;

  const { data: firstPayment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .select('customer_email')
    .eq('pass_id', passId)
    .eq('sequence_type', 'first')
    .maybeSingle();

  if (paymentErr) throw paymentErr;

  return { ...pass, customer_email: firstPayment?.customer_email ?? null };
}

/**
 * Inserts a payments row for a Mollie-subscription-triggered recurring
 * charge — keeps the "one row per charge" invoicing model intact for these
 * too, since no payments row exists ahead of time for recurring charges.
 */
export async function insertRecurringPaymentRow({ pass, molliePayment, customerEmail }) {
  const amount_cents = Math.round(parseFloat(molliePayment.amount.value) * 100);
  const isPaid       = molliePayment.status === 'paid';
  const now          = new Date().toISOString();

  let invoiceNumber = null;
  if (isPaid) {
    const { data: invoiceNum, error: invoiceErr } = await supabaseAdmin.rpc('generate_invoice_number');
    if (invoiceErr) throw invoiceErr;
    invoiceNumber = invoiceNum;
  }

  const { data, error } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: molliePayment.id,
      customer_email:    customerEmail,
      customer_name:     pass.customer_name,
      pass_type:         pass.pass_type,
      pass_id:           pass.id,
      amount_cents,
      original_amount:   amount_cents / 100,
      discount_amount:   0,
      final_amount:      amount_cents / 100,
      referrer_type:     REFERRER_TYPE.NONE,
      sequence_type:     'recurring',
      mollie_customer_id: pass.mollie_customer_id,
      mollie_subscription_id: pass.mollie_subscription_id,
      status:            isPaid ? 'paid' : molliePayment.status,
      invoice_number:    invoiceNumber,
      paid_at:           isPaid ? now : null,
      processed_at:      now,
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

/**
 * Extends a subscription pass's expiration by 1 month after a successful
 * recurring charge.
 */
export async function extendPassExpiration(passId, currentExpirationDate) {
  const currentExpiryAmsterdam = toZonedTime(new Date(currentExpirationDate), TIMEZONE);
  const newExpiryAmsterdam     = addMonths(currentExpiryAmsterdam, 1);
  const newExpiryUtc           = fromZonedTime(newExpiryAmsterdam, TIMEZONE);

  const { error } = await supabaseAdmin
    .from('passes')
    .update({ expiration_date: newExpiryUtc.toISOString(), status: 'active' })
    .eq('id', passId);

  if (error) throw error;
}

/**
 * Invalidates a subscription pass after a failed recurring charge and
 * cancels the Mollie subscription so it stops retrying.
 */
export async function invalidateRecurringPass({ passId, mollieCustomerId, mollieSubscriptionId }) {
  const { error } = await supabaseAdmin
    .from('passes')
    .update({ status: 'invalid' })
    .eq('id', passId);

  if (error) throw error;

  if (mollieCustomerId && mollieSubscriptionId) {
    try {
      await mollieClient.customerSubscriptions.cancel(mollieSubscriptionId, { customerId: mollieCustomerId });
    } catch (err) {
      console.error(`[webhook] Failed to cancel Mollie subscription ${mollieSubscriptionId}:`, err.message);
    }
  }
}

// ─── Customer linking ─────────────────────────────────────────────────────────

export async function linkPassToCustomer(passUuid, customerEmail, passInfo = {}) {
  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('email', customerEmail)
      .maybeSingle();

    if (!profile) return;

    await supabaseAdmin
      .from('passes')
      .update({ customer_id: profile.id })
      .eq('id', passUuid);

    if (passInfo.paymentRowId) {
      await supabaseAdmin
        .from('payments')
        .update({ customer_id: profile.id })
        .eq('id', passInfo.paymentRowId);
    }

    console.log(`[webhook] Pass linked to customer | pass=${passUuid} | customer=${profile.id}`);

    const label = PASS_TYPE_LABELS[passInfo.passType] ?? passInfo.passType;
    await createActivity({
      customerId:  profile.id,
      type:        ACTIVITY_TYPE.PASS_PURCHASED,
      title:       'Pass purchased',
      description: label,
      metadata:    { pass_id: passUuid, pass_type: passInfo.passType, expiration_date: passInfo.expirationDate },
    });
  } catch (err) {
    console.error('[webhook] linkPassToCustomer error (silent):', err.message);
  }
}

// ─── Refund ───────────────────────────────────────────────────────────────────

/**
 * Invalidates the pass and marks all associated rewards as Invalid.
 */
export async function invalidatePassByPayment(paymentRowId) {
  const { data: payment, error: pErr } = await supabaseAdmin
    .from('payments')
    .select('pass_id')
    .eq('id', paymentRowId)
    .maybeSingle();

  if (pErr) throw pErr;
  if (!payment?.pass_id) return;

  const { data: pass, error: passFetchErr } = await supabaseAdmin
    .from('passes')
    .select('customer_id, pass_type')
    .eq('id', payment.pass_id)
    .maybeSingle();

  if (passFetchErr) throw passFetchErr;

  const { error: passErr } = await supabaseAdmin
    .from('passes')
    .update({ status: 'invalid' })
    .eq('id', payment.pass_id);

  if (passErr) throw passErr;

  if (pass?.customer_id) {
    const label = PASS_TYPE_LABELS[pass.pass_type] ?? pass.pass_type;
    createActivity({
      customerId:  pass.customer_id,
      type:        ACTIVITY_TYPE.PASS_REFUNDED,
      title:       'Pass refunded',
      description: label,
      metadata:    { pass_id: payment.pass_id },
    });
  }

  // Mark any pending/approved rewards for this payment as Invalid
  const { error: rewardErr } = await supabaseAdmin
    .from('rewards')
    .update({ status: REWARD_STATUS.INVALID })
    .eq('payment_id', paymentRowId)
    .in('status', [REWARD_STATUS.PENDING, REWARD_STATUS.APPROVED]);

  if (rewardErr) {
    console.error('[webhook] Failed to invalidate rewards for payment:', paymentRowId, rewardErr.message);
  }
}

// ─── User referral attribution ────────────────────────────────────────────────

/**
 * Attributes a user (customer-to-customer) referral reward.
 *
 * Steps:
 *   a. Look up the referring pass by its public pass_id
 *   b. Self-referral guard (buyer email must not match referrer's email)
 *   c. Insert legacy referrals row (kept for backwards compatibility)
 *   d. Insert rewards row (new system) with Pending status
 *   e. Set referred_by_pass_id on the new pass
 *
 * Silently skips on any error — never blocks the webhook response.
 *
 * @param {object} opts
 * @param {string} opts.referralCode  - pass_id of the referring pass
 * @param {string} opts.newPassId     - passes.id (uuid) of the just-created pass
 * @param {string} opts.paymentId     - payments.id (uuid) linked to this purchase
 * @param {string} opts.buyerEmail      - guards against self-referral
 * @param {number} opts.originalAmount  - original pass price in euros (before any discount)
 */
export async function applyUserReferral({ referralCode, newPassId, paymentId, buyerEmail, originalAmount }) {
  try {
    if (!referralCode) return;

    // a. Find the referring pass
    const { data: referrer, error: rErr } = await supabaseAdmin
      .from('passes')
      .select('id, customer_id')
      .eq('pass_id', referralCode)
      .maybeSingle();

    if (rErr || !referrer) {
      console.warn('[webhook] Referral code not found:', referralCode);
      return;
    }

    // b. Self-referral guard
    if (referrer.customer_id) {
      const { data: referrerProfile } = await supabaseAdmin
        .from('profiles')
        .select('email')
        .eq('id', referrer.customer_id)
        .maybeSingle();

      if (referrerProfile?.email === buyerEmail) {
        console.warn('[webhook] Self-referral detected — skipping:', buyerEmail);
        return;
      }
    }

    // c. Compute reward amount via the single canonical formula in referralCalculator
    const { referrerReward, referrerRewardPct } = calcUserReferral(originalAmount);

    const { error: rewardErr } = await supabaseAdmin
      .from('rewards')
      .insert({
        payment_id:             paymentId,
        pass_id:                newPassId,
        referrer_id:            referrer.id,
        referral_type:          REFERRER_TYPE.USER,
        reward_amount:          referrerReward,
        reward_percentage_used: referrerRewardPct * 100,
        status:                 REWARD_STATUS.PENDING,
      });

    if (rewardErr) {
      console.error('[webhook] Reward insert error:', rewardErr.message);
      return;
    }

    // e. Link new pass back to its referrer
    await supabaseAdmin
      .from('passes')
      .update({ referred_by_pass_id: referrer.id })
      .eq('id', newPassId);

    console.log(
      `[webhook] User referral reward created | referrer=${referrer.id} → pass=${newPassId} | reward=€${referrerReward}`
    );

    if (referrer.customer_id) {
      createActivity({
        customerId:  referrer.customer_id,
        type:        ACTIVITY_TYPE.CREDIT_EARNED,
        title:       'Referral credit earned',
        description: `€${referrerReward} pending approval`,
        metadata:    { pass_id: newPassId, reward_amount: referrerReward },
      });
    }
  } catch (err) {
    console.error('[webhook] applyUserReferral unexpected error (silent):', err.message);
  }
}

// ─── Partner attribution ──────────────────────────────────────────────────────

/**
 * Attributes a partner referral when a pass is purchased via a partner link.
 * Records attribution in partner_referrals and creates a rewards row for the vendor.
 * Silently skips on any error or inactive partner.
 *
 * @param {object} opts
 * @param {string} opts.partnerCode  - partners.referral_code (from metadata)
 * @param {string} opts.newPassId    - passes.id (uuid) of the just-created pass
 * @param {string} opts.paymentId    - payments.id (uuid) linked to this purchase
 * @param {string} opts.passType       - pass_type of the purchased pass
 * @param {number} opts.originalAmount - original pass price in euros (before any discount)
 */
export async function applyPartnerReferral({ partnerCode, newPassId, paymentId, passType, originalAmount }) {
  try {
    if (!partnerCode) return;

    const { data: partner, error: pErr } = await supabaseAdmin
      .from('partners')
      .select('id')
      .eq('referral_code', partnerCode)
      .eq('active', true)
      .maybeSingle();

    if (pErr || !partner) {
      console.warn('[webhook] Partner referral code not found or inactive:', partnerCode);
      return;
    }

    // a. Insert partner_referrals attribution row (UNIQUE on pass_id)
    const { error: refErr } = await supabaseAdmin
      .from('partner_referrals')
      .upsert(
        { partner_id: partner.id, pass_id: newPassId },
        { onConflict: 'pass_id', ignoreDuplicates: true }
      );

    if (refErr) {
      console.error('[webhook] Partner referral insert error:', refErr.message);
      return;
    }

    // b. Link pass back to partner
    await supabaseAdmin
      .from('passes')
      .update({ partner_id: partner.id })
      .eq('id', newPassId);

    // c. Compute vendor reward via the single canonical formula in referralCalculator
    let vendorReward, vendorRewardPct;
    try {
      ({ vendorReward, vendorRewardPct } = calcVendorReferral(originalAmount, passType));
    } catch (calcErr) {
      console.warn('[webhook] calcVendorReferral error:', calcErr.message);
      return;
    }

    const { error: rewardErr } = await supabaseAdmin
      .from('rewards')
      .insert({
        payment_id:             paymentId,
        pass_id:                newPassId,
        referrer_id:            partner.id,
        referral_type:          REFERRER_TYPE.VENDOR,
        reward_amount:          vendorReward,
        reward_percentage_used: vendorRewardPct * 100,
        status:                 REWARD_STATUS.PENDING,
      });

    if (rewardErr) {
      console.error('[webhook] Partner reward insert error:', rewardErr.message);
      return;
    }

    console.log(
      `[webhook] Partner referral attributed: partner=${partner.id} → pass=${newPassId} | reward=€${vendorReward}`
    );
  } catch (err) {
    console.error('[webhook] applyPartnerReferral unexpected error (silent):', err.message);
  }
}

// ─── Localgifts ─────────────────────────────────────────────────────────────
// LG's gift-instance creation/delivery logic has been extracted to
// services/lg.webhook.service.js (Phase 1 decoupling — see
// BACKEND/LG_BACKEND_ASSESSMENT.md). Nothing LG-specific remains in this
// file; controllers/webhook.controller.js imports LG functions from there.
