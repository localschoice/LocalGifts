/**
 * services/checkout.service.js
 *
 * Data-layer operations for the POST /api/checkout endpoint.
 *
 * Responsibilities:
 *   createPendingPayment()    — inserts a payments row before calling Mollie
 *   updatePaymentMollieId()   — stores the real Mollie payment id after creation
 *   upsertCustomer()          — creates or links a Supabase Auth user if password provided
 */

import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';

// ─── Payments ─────────────────────────────────────────────────────────────────

/**
 * Inserts a pending payments row before the Mollie call.
 * mollie_payment_id is set to a temporary unique placeholder so the UNIQUE
 * constraint is satisfied before we get the real id back from Mollie.
 *
 * @returns {Promise<string>} The new payment row's internal uuid
 */
export async function createPendingPayment({
  customer_email,
  customer_name,
  pass_type,
  terms_accepted_at,
  amount_cents,
  original_amount,
  discount_amount,
  final_amount,
  referrer_type = 'none',
  discount_percent = null,
  discount_code = null,
  code_type = null,
  locale = 'nl',
  sequence_type = 'oneoff',
  mollie_customer_id = null,
}) {
  const placeholder = `pending_${nanoid(16)}`;

  const { data, error } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: placeholder,
      customer_email,
      customer_name,
      pass_type,
      terms_accepted_at,
      amount_cents,
      original_amount,
      discount_amount,
      final_amount,
      referrer_type,
      discount_percent,
      discount_code,
      code_type,
      locale,
      sequence_type,
      mollie_customer_id,
      status: 'pending',
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

/**
 * Updates the payments row with the real Mollie payment id returned after creation.
 *
 * @param {string} paymentRowId   - payments.id (uuid)
 * @param {string} molliePaymentId - e.g. 'tr_xxxxxxxx'
 */
export async function updatePaymentMollieId(paymentRowId, molliePaymentId) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ mollie_payment_id: molliePaymentId })
    .eq('id', paymentRowId);

  if (error) throw error;
}

// ─── Customer upsert ──────────────────────────────────────────────────────────

/**
 * Creates a Supabase Auth user + profiles row if none exists for this email,
 * or updates the password if the user already exists.
 *
 * Only called when password is provided in the checkout body.
 *
 * @param {{ email: string, name: string, password: string, locale?: string }} opts
 * @returns {Promise<void>}
 */
export async function upsertCustomer({ email, name, password, locale = 'nl' }) {
  const { data, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: false,
    user_metadata: { name, locale },
  });

  if (!createErr) {
    // New auth user created — insert profile row
    await supabaseAdmin
      .from('profiles')
      .insert({ id: data.user.id, name, email, locale });
    return;
  }

  // User already exists — update their password and look up their profile id
  if (
    createErr.message?.toLowerCase().includes('already been registered') ||
    createErr.message?.toLowerCase().includes('already registered')
  ) {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (profile) {
      await supabaseAdmin.auth.admin.updateUserById(profile.id, { password });
    }
    return;
  }

  throw createErr;
}
