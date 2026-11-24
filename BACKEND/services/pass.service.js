/**
 * services/pass.service.js
 *
 * Data layer for GET /api/pass/:secure_token — the private My Pass endpoint.
 *
 * Two queries run sequentially:
 *   1. getPassByToken()      — fetch pass row by secure_token
 *   2. getReferralStats()    — count referrals and sum credit for this pass
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Fetches a pass record by its private secure_token.
 *
 * Selects only the fields needed by the My Pass endpoint.
 * Internal fields (id used only for referral stats query), secure_token,
 * payment details, and customer PII are never returned in the API response.
 *
 * @param {string} token - The 64-char hex secure_token from the customer's email
 * @returns {Promise<object|null>} Pass row or null if not found
 * @throws {Error} On Supabase query failure
 */
export async function getPassByToken(token) {
  const { data, error } = await supabaseAdmin
    .from('passes')
    .select(`
      id,
      pass_id,
      pass_type,
      status,
      activation_date,
      expiration_date,
      referral_link
    `)
    .eq('secure_token', token)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Computes referral stats for a pass from the rewards table.
 * Only counts rewards that are not Invalid (Pending, Approved, or Paid).
 *
 * @param {string} passUuid - passes.id (internal uuid)
 * @returns {Promise<{ total_referrals: number, total_credit_cents: number }>}
 */
export async function getReferralStats(passUuid) {
  const { data, error } = await supabaseAdmin
    .from('rewards')
    .select('reward_amount, status')
    .eq('referrer_id', passUuid)
    .eq('referral_type', 'user')
    .neq('status', 'Invalid');

  if (error) {
    console.error('[pass.service] getReferralStats error:', error.message);
    return { total_referrals: 0, total_credit_cents: 0 };
  }

  const rows = data || [];
  return {
    total_referrals:    rows.length,
    // reward_amount is in euros — convert to cents for API backwards-compatibility
    total_credit_cents: Math.round(rows.reduce((sum, r) => sum + (r.reward_amount ?? 0), 0) * 100),
  };
}
