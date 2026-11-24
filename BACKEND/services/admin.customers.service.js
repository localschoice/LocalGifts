/**
 * services/admin.profiles.service.js
 *
 * Data layer for admin customer management endpoints.
 * All queries use the service role client (bypasses RLS).
 *
 * Exports:
 *   getAdminCustomers(opts)   → paginated customer list with optional filters
 *   getAdminCustomerById(id)  → full customer detail with referral history
 *   updateCustomerLocale(id, locale) → admin view/change (client doc
 *     "LG - Review" point 4 — Admin must be able to view AND change an
 *     account's primary language, not just view it; this was previously
 *     read-only in CustomerDetailSheet.jsx with no write path anywhere).
 *     Not routed through `audit_events` — that table's `partner_id` is
 *     NOT NULL (business-scoped by design, see its own migration), and no
 *     customer-scoped audit table exists in this codebase; a genuinely new
 *     audit mechanism for one narrow, low-risk field is a bigger change
 *     than this fix needs.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { computeLiveStatus, resolveReferralSource } from './admin.passes.service.js';

const CUSTOMER_FIELDS = `
  id,
  name,
  email,
  locale,
  created_at
`;

// ─── List profiles ───────────────────────────────────────────────────────────

/**
 * @param {object} opts
 * @param {string}  [opts.search]        - partial match on name or email
 * @param {number}  [opts.min_referrals] - filter: live referral count >= value (applied post-fetch)
 * @param {number}  [opts.page=1]
 * @param {number}  [opts.limit=20]
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }>}
 */
export async function getAdminCustomers({ search, min_referrals, page = 1, limit = 20 }) {
  const offset = (page - 1) * limit;

  // Direct user report (2026-10-05) — `profiles` is the one shared account
  // table both Locals Choice and LocalGifts customers sign into, so the
  // classic /admin Customers list was showing LocalGifts-only accounts
  // (people who've never touched a pass/referral) mixed in with real LC
  // customers. `passes!inner(id)` restricts this list to profiles with at
  // least one real pass row — the one genuine LC-participation signal —
  // same role `submitted_at` plays for distinguishing LG partners from LC
  // ones on the Partners page. PostgREST's resource embedding still
  // returns one row per profile (not one per matching pass), so this
  // doesn't introduce duplicates.
  let query = supabaseAdmin
    .from('profiles')
    .select(`${CUSTOMER_FIELDS}, passes!inner(id)`, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (search) {
    query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
  }

  // min_referrals filter is applied in JS below (count comes from rewards table now)
  if (!min_referrals) {
    query = query.range(offset, offset + limit - 1);
  }

  const { data: profiles, error, count } = await query;
  if (error) throw error;

  // Enrich each customer with live referral stats from the rewards table
  // (`passes` here is just the inner-join marker from the query above —
  // drop it so callers only ever see the real CUSTOMER_FIELDS shape).
  const enriched = await Promise.all(
    (profiles ?? []).map(async ({ passes: _passesMarker, ...c }) => {
      const { total_referrals, total_credit_cents } = await getLiveReferralStats(c.id);
      return { ...c, total_referrals, total_credit_cents };
    })
  );

  // Apply min_referrals filter post-enrichment if requested
  const filtered = min_referrals
    ? enriched.filter((c) => c.total_referrals >= min_referrals)
    : enriched;

  // Re-paginate when min_referrals filter was applied in JS
  const paginated = min_referrals ? filtered.slice(offset, offset + limit) : filtered;
  const total     = min_referrals ? filtered.length : (count ?? enriched.length);

  return { data: paginated, total, page, limit };
}

// ─── Single customer detail ───────────────────────────────────────────────────

/**
 * @param {string} id - profiles.id (uuid)
 * @returns {Promise<object|null>}
 */
export async function getAdminCustomerById(id) {
  const { data: customer, error: custErr } = await supabaseAdmin
    .from('profiles')
    .select(CUSTOMER_FIELDS)
    .eq('id', id)
    .maybeSingle();

  if (custErr) throw custErr;
  if (!customer) return null;

  // Get all passes belonging to this customer (full detail, newest first)
  const { data: passList } = await supabaseAdmin
    .from('passes')
    .select(`
      id,
      pass_id,
      pass_type,
      status,
      activation_date,
      expiration_date,
      referral_link,
      referred_by_pass_id,
      partner_id,
      price_cents,
      created_at
    `)
    .eq('customer_id', id)
    .order('created_at', { ascending: false });

  const passes  = passList ?? [];
  const passIds = passes.map((p) => p.id);

  // Fetch reward history + payments + per-pass referral sources in parallel
  const [{ data: rewardRows, error: rewardErr }, { data: paymentRows }, referralSources] = await Promise.all([
    passIds.length
      ? supabaseAdmin
          .from('rewards')
          .select(`
            pass_id,
            reward_amount,
            status,
            created_at,
            passes!rewards_pass_id_fkey ( pass_type )
          `)
          .in('referrer_id', passIds)
          .neq('status', 'Invalid')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    passIds.length
      ? supabaseAdmin
          .from('payments')
          .select('pass_id, pass_type, amount_cents, final_amount, status, processed_at, created_at')
          .in('pass_id', passIds)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    Promise.all(passes.map((p) =>
      resolveReferralSource({ referred_by_pass_id: p.referred_by_pass_id, partner_id: p.partner_id })
    )),
  ]);

  if (rewardErr) throw rewardErr;

  const referral_history = (rewardRows ?? []).map((r) => ({
    referred_pass_id:  r.pass_id,
    pass_type:         r.passes?.pass_type ?? null,
    reward_amount:     r.reward_amount,
    credit_cents:      Math.round((r.reward_amount ?? 0) * 100),
    status:            r.status,
    created_at:        r.created_at,
  }));

  const total_referrals    = referral_history.length;
  const total_credit_cents = referral_history.reduce((s, r) => s + r.credit_cents, 0);

  // ── Pass history with live status + referral source per pass ─────────────
  const passUuidToPublic = Object.fromEntries(passes.map((p) => [p.id, p.pass_id]));

  const pass_history = passes.map((p, i) => ({
    id:               p.id,
    pass_id:          p.pass_id,
    pass_type:        p.pass_type,
    status:           computeLiveStatus(p.status, p.expiration_date),
    activation_date:  p.activation_date,
    expiration_date:  p.expiration_date,
    referral_link:    p.referral_link,
    price_cents:      p.price_cents ?? null,
    referral_source:  referralSources[i],
    created_at:       p.created_at,
  }));

  const active_pass = pass_history.find((p) => p.status === 'Active') ?? null;

  // ── Purchase history (one row per payment) ───────────────────────────────
  const purchase_history = (paymentRows ?? []).map((p) => ({
    pass_id:      passUuidToPublic[p.pass_id] ?? null,
    pass_type:    p.pass_type,
    amount_cents: p.amount_cents ?? (p.final_amount != null ? Math.round(Number(p.final_amount) * 100) : null),
    status:       p.status ?? null,
    paid_at:      p.processed_at ?? p.created_at ?? null,
  }));

  // ── Referral identity ────────────────────────────────────────────────────
  // Referral code is pass-scoped → surface the active (or most recent) pass's code.
  const primaryPass  = active_pass ?? pass_history[0] ?? null;
  const referral_code = primaryPass?.pass_id ?? null;
  const referral_link = primaryPass?.referral_link ?? null;
  // "Referred by" reflects how this customer was acquired → their first-ever pass.
  const firstPass     = pass_history[pass_history.length - 1] ?? null;
  const referred_by   = firstPass?.referral_source ?? null;

  return {
    ...customer,
    referral_code,
    referral_link,
    referred_by,
    active_pass,
    pass_history,
    purchase_history,
    total_referrals,
    total_credit_cents,
    referral_history,
  };
}

// ─── Update ────────────────────────────────────────────────────────────────

export async function updateCustomerLocale(id, locale) {
  if (locale !== 'nl' && locale !== 'en') {
    const err = new Error('locale must be one of: nl, en');
    err.code = 'invalid_locale';
    err.status = 400;
    throw err;
  }
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update({ locale })
    .eq('id', id)
    .select('id, locale')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const err = new Error('Customer not found');
    err.code = 'customer_not_found';
    err.status = 404;
    throw err;
  }
  return data;
}

// ─── Internal helper ──────────────────────────────────────────────────────────

async function getLiveReferralStats(customerId) {
  const { data: passList } = await supabaseAdmin
    .from('passes')
    .select('id')
    .eq('customer_id', customerId);

  const passIds = (passList ?? []).map((p) => p.id);
  if (!passIds.length) return { total_referrals: 0, total_credit_cents: 0 };

  const { data: rewards } = await supabaseAdmin
    .from('rewards')
    .select('reward_amount')
    .in('referrer_id', passIds)
    .neq('status', 'Invalid');

  const rows = rewards ?? [];
  return {
    total_referrals:    rows.length,
    total_credit_cents: Math.round(rows.reduce((s, r) => s + (r.reward_amount ?? 0), 0) * 100),
  };
}
