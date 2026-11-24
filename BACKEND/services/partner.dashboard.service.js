/**
 * services/partner.dashboard.service.js
 *
 * Data layer for the private partner dashboard — accessed via an
 * unguessable dashboard_token that is emailed to approved partners.
 * No admin JWT required; the token itself is the access control.
 *
 * Exports:
 *   getPartnerDashboard(token)               → summary stats or null
 *   getPartnerReferrals(token, { page, limit }) → paginated reward rows or null
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

// ─── Internal helper ──────────────────────────────────────────────────────────

/**
 * Resolves a partner row by dashboard_token.
 * Returns null when the token is unknown.
 *
 * @param {string} token
 * @returns {Promise<{ id: string, name: string, referral_code: string, created_at: string }|null>}
 */
async function resolvePartner(token) {
  const { data, error } = await supabaseAdmin
    .from('partners')
    .select('id, name, referral_code, created_at')
    .eq('dashboard_token', token)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

async function getPartnerLocations(partner_id) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, city:cities(name), scan_token')
    .eq('partner_id', partner_id)
    .eq('active', true)
    .order('name', { ascending: true });

  if (error) throw error;

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  return (data ?? []).map((loc) => ({
    id:        loc.id,
    name:      loc.name,
    city:      loc.city?.name ?? null,
    claim_url: loc.scan_token ? `${frontendUrl}/claim/${loc.scan_token}` : null,
  }));
}

// ─── Dashboard summary ────────────────────────────────────────────────────────

/**
 * Returns the full partner dashboard summary.
 *
 * @param {string} token - 64-char dashboard_token from the partner's email link
 * @returns {Promise<object|null>} null when token not found
 */
export async function getPartnerDashboard(token) {
  const partner = await resolvePartner(token);
  if (!partner) return null;

  // Fetch rewards and locations in parallel
  const [{ data: rewardRows, error: rErr }, locations] = await Promise.all([
    supabaseAdmin
      .from('rewards')
      .select(`reward_amount, status, passes ( pass_type )`)
      .eq('referrer_id', partner.id)
      .eq('referral_type', 'vendor'),
    getPartnerLocations(partner.id),
  ]);

  if (rErr) throw rErr;

  const rows = rewardRows ?? [];

  // Aggregate
  const statusTotals   = { Pending: 0, Approved: 0, Paid: 0, Invalid: 0 };
  const earningsByType = { '3days': 0, '3weeks': 0, '3months': 0, '1year': 0 };
  let totalRewards   = 0;
  let totalReferrals = 0;

  for (const r of rows) {
    const amount = Number(r.reward_amount);
    statusTotals[r.status] = (statusTotals[r.status] ?? 0) + amount;

    if (r.status !== 'Invalid') {
      totalRewards += amount;
      totalReferrals++;
      const pt = r.passes?.pass_type;
      if (pt && earningsByType[pt] !== undefined) {
        earningsByType[pt] += amount;
      }
    }
  }

  const round2 = (n) => Math.round(n * 100) / 100;

  return {
    name:          partner.name,
    referral_code: partner.referral_code,
    referral_link: `${process.env.APP_URL}/ref/partner/${partner.referral_code}`,
    active_since:  partner.created_at,
    locations,
    total_rewards: round2(totalRewards),
    rewards_by_status: {
      Pending:  round2(statusTotals.Pending),
      Approved: round2(statusTotals.Approved),
      Paid:     round2(statusTotals.Paid),
      Invalid:  round2(statusTotals.Invalid),
    },
    total_referrals:      totalReferrals,
    earnings_by_pass_type: {
      '3days':   round2(earningsByType['3days']),
      '3weeks':  round2(earningsByType['3weeks']),
      '3months': round2(earningsByType['3months']),
      '1year':   round2(earningsByType['1year']),
    },
  };
}

// ─── Paginated referrals ──────────────────────────────────────────────────────

/**
 * Returns a paginated list of reward rows for a partner's dashboard.
 *
 * @param {string} token
 * @param {{ page?: number, limit?: number }} opts
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }|null>}
 */
export async function getPartnerReferrals(token, { page = 1, limit = 20 } = {}) {
  const partner = await resolvePartner(token);
  if (!partner) return null;

  const offset = (page - 1) * limit;

  const { data: rows, error: rErr, count } = await supabaseAdmin
    .from('rewards')
    .select(`
      id,
      reward_amount,
      status,
      created_at,
      passes ( pass_id, pass_type )
    `, { count: 'exact' })
    .eq('referrer_id', partner.id)
    .eq('referral_type', 'vendor')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (rErr) throw rErr;

  const data = (rows ?? []).map((r) => ({
    pass_code:     r.passes?.pass_id   ?? null,
    pass_type:     r.passes?.pass_type ?? null,
    reward_amount: Number(r.reward_amount),
    status:        r.status,
    created_at:    r.created_at,
  }));

  return { data, total: count ?? 0, page, limit };
}
