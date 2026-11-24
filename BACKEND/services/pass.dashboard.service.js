/**
 * services/pass.dashboard.service.js
 *
 * Data layer for the public (token-gated) customer pass dashboard endpoints.
 * The secure_token from the confirmation email is the sole access control.
 *
 * Exports:
 *   getPassDashboard(token)                     → credit summary or null
 *   getPassReferrals(token, { page, limit })    → paginated reward rows or null
 */

import { toZonedTime } from 'date-fns-tz';
import supabaseAdmin from '../config/supabaseAdmin.js';

const TIMEZONE = 'Europe/Amsterdam';

// ─── Internal helper ──────────────────────────────────────────────────────────

/**
 * Resolves a pass row by secure_token.
 * Returns null when the token is unknown.
 */
async function resolvePass(token) {
  const { data, error } = await supabaseAdmin
    .from('passes')
    .select('id, pass_type, status, activation_date, expiration_date, referral_link')
    .eq('secure_token', token)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

/**
 * Computes live pass status in the Europe/Amsterdam timezone.
 * Mirrors the logic in pass.controller.js.
 */
function computeLiveStatus(storedStatus, expirationDate) {
  if (storedStatus === 'invalid') return 'Invalid';
  const nowAmsterdam    = toZonedTime(new Date(), TIMEZONE);
  const expiryAmsterdam = toZonedTime(new Date(expirationDate), TIMEZONE);
  return nowAmsterdam > expiryAmsterdam ? 'Expired' : 'Active';
}

// ─── Dashboard summary ────────────────────────────────────────────────────────

/**
 * Returns the full credit summary for a customer pass.
 *
 * @param {string} token - 64-char secure_token from the customer's email link
 * @returns {Promise<object|null>} null when token not found
 */
export async function getPassDashboard(token) {
  const pass = await resolvePass(token);
  if (!pass) return null;

  const { data: rewardRows, error: rErr } = await supabaseAdmin
    .from('rewards')
    .select(`
      reward_amount,
      status,
      passes ( pass_type )
    `)
    .eq('referrer_id', pass.id)
    .eq('referral_type', 'user');

  if (rErr) throw rErr;

  const rows = rewardRows ?? [];

  const statusTotals = { Pending: 0, Approved: 0, Paid: 0, Invalid: 0 };
  const creditByType = { '3days': 0, '3weeks': 0, '3months': 0, '1year': 0 };
  let totalCredit    = 0;
  let totalReferrals = 0;

  for (const r of rows) {
    const amount = Number(r.reward_amount);
    statusTotals[r.status] = (statusTotals[r.status] ?? 0) + amount;

    if (r.status !== 'Invalid') {
      totalCredit    += amount;
      totalReferrals += 1;
      const pt = r.passes?.pass_type;
      if (pt && creditByType[pt] !== undefined) {
        creditByType[pt] += amount;
      }
    }
  }

  const round2 = (n) => Math.round(n * 100) / 100;

  return {
    pass_type:        pass.pass_type,
    status:           computeLiveStatus(pass.status, pass.expiration_date),
    activation_date:  pass.activation_date,
    expiration_date:  pass.expiration_date,
    referral_link:    pass.referral_link,
    total_credit:     round2(totalCredit),
    total_referrals:  totalReferrals,
    credit_by_status: {
      Pending:  round2(statusTotals.Pending),
      Approved: round2(statusTotals.Approved),
      Paid:     round2(statusTotals.Paid),
      Invalid:  round2(statusTotals.Invalid),
    },
    credit_by_pass_type: {
      '3days':   round2(creditByType['3days']),
      '3weeks':  round2(creditByType['3weeks']),
      '3months': round2(creditByType['3months']),
      '1year':   round2(creditByType['1year']),
    },
  };
}

// ─── Paginated referrals ──────────────────────────────────────────────────────

/**
 * Returns a paginated list of reward rows for a customer pass's referral history.
 *
 * @param {string} token
 * @param {{ page?: number, limit?: number }} opts
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }|null>}
 */
export async function getPassReferrals(token, { page = 1, limit = 10 } = {}) {
  const pass = await resolvePass(token);
  if (!pass) return null;

  const offset = (page - 1) * limit;

  const { data: rows, error: rErr, count } = await supabaseAdmin
    .from('rewards')
    .select(`
      reward_amount,
      status,
      created_at,
      passes ( pass_id, pass_type )
    `, { count: 'exact' })
    .eq('referrer_id', pass.id)
    .eq('referral_type', 'user')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (rErr) throw rErr;

  const data = (rows ?? []).map((r) => ({
    pass_code:     r.passes?.pass_id   ?? null,
    pass_type:     r.passes?.pass_type ?? null,
    credit_amount: Number(r.reward_amount),
    status:        r.status,
    created_at:    r.created_at,
  }));

  return { data, total: count ?? 0, page, limit };
}
