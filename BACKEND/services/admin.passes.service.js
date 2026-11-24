/**
 * services/admin.passes.service.js
 *
 * Data layer for admin pass management endpoints.
 * All queries use the service role client (bypasses RLS).
 *
 * Exports:
 *   getAdminPasses(opts)         → paginated pass list with live status + referral count
 *   getAdminPassById(id)         → full pass detail including scan stats
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { toZonedTime } from 'date-fns-tz';

const TIMEZONE = 'Europe/Amsterdam';

// ─── Status helpers ───────────────────────────────────────────────────────────

/**
 * Computes live pass status in Europe/Amsterdam timezone.
 * @param {string} storedStatus
 * @param {string|Date} expirationDate
 * @returns {'Active'|'Expired'|'Invalid'}
 */
export function computeLiveStatus(storedStatus, expirationDate) {
  if (storedStatus === 'invalid') return 'Invalid';
  const nowAms   = toZonedTime(new Date(), TIMEZONE);
  const expiryAms = toZonedTime(new Date(expirationDate), TIMEZONE);
  return nowAms > expiryAms ? 'Expired' : 'Active';
}

// ─── List passes ─────────────────────────────────────────────────────────────

/**
 * Fetches a paginated list of passes for the admin panel.
 *
 * Filters applied in JS after fetch (status is computed live, not stored).
 * search is matched against pass_id only at DB level (no customer join for now).
 *
 * @param {object} opts
 * @param {string}  [opts.status]    - 'Active' | 'Expired' | 'Invalid' (computed)
 * @param {string}  [opts.pass_type] - '3days' | '3weeks' | '3months'
 * @param {string}  [opts.search]    - partial match on pass_id
 * @param {number}  [opts.page=1]
 * @param {number}  [opts.limit=20]
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }>}
 */
export async function getAdminPasses({ status, pass_type, search, page = 1, limit = 20 }) {
  // ── Base query — no secure_token selected ────────────────────────────────
  let query = supabaseAdmin
    .from('passes')
    .select(`
      id,
      pass_id,
      pass_type,
      status,
      activation_date,
      expiration_date,
      referral_link,
      created_at,
      profiles ( name, email )
    `, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (pass_type) query = query.eq('pass_type', pass_type);

  if (search) {
    // Find customer IDs whose name or email matches, then OR with pass_id at the passes level.
    // Cross-table OR isn't supported in a single Supabase .or() call, so we resolve the
    // customer side first and combine with an IN condition.
    const { data: matchedProfiles } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .or(`name.ilike.%${search}%,email.ilike.%${search}%`);

    const customerIds = (matchedProfiles || []).map((c) => c.id);

    if (customerIds.length > 0) {
      query = query.or(`pass_id.ilike.%${search}%,customer_id.in.(${customerIds.join(',')})`);
    } else {
      query = query.ilike('pass_id', `%${search}%`);
    }
  }

  const { data: rows, error, count } = await query;

  if (error) throw error;

  // ── Fetch referral counts separately (referrer_id has no FK constraint) ──
  const passIds = (rows || []).map((r) => r.id);
  let referralCountMap = {};
  if (passIds.length > 0) {
    const { data: rewardRows } = await supabaseAdmin
      .from('rewards')
      .select('referrer_id')
      .in('referrer_id', passIds)
      .neq('status', 'Invalid');
    (rewardRows || []).forEach((r) => {
      referralCountMap[r.referrer_id] = (referralCountMap[r.referrer_id] || 0) + 1;
    });
  }

  let passes = (rows || []).map((row) => {
    const liveStatus      = computeLiveStatus(row.status, row.expiration_date);
    const total_referrals = referralCountMap[row.id] || 0;

    return {
      id:              row.id,
      pass_id:         row.pass_id,
      pass_type:       row.pass_type,
      status:          liveStatus,
      activation_date: row.activation_date,
      expiration_date: row.expiration_date,
      referral_link:   row.referral_link,
      created_at:      row.created_at,
      total_referrals,
      customer_name:   row.profiles?.name  ?? null,
      customer_email:  row.profiles?.email ?? null,
    };
  });

  // ── Apply live status filter (must be post-compute) ──────────────────────
  if (status) {
    passes = passes.filter((p) => p.status === status);
  }

  const total = status ? passes.length : (count ?? passes.length);

  // ── Paginate ─────────────────────────────────────────────────────────────
  const offset    = (page - 1) * limit;
  const paginated = passes.slice(offset, offset + limit);

  return { data: paginated, total, page, limit };
}

// ─── Single pass detail ───────────────────────────────────────────────────────

/**
 * Fetches a single pass by internal uuid id for the admin detail view.
 * Includes scan stats (count + last scanned) and referral credit totals.
 *
 * @param {string} id - passes.id (uuid)
 * @returns {Promise<object|null>}
 */
export async function getAdminPassById(id) {
  const [{ data: row, error }, { data: rewardRows }, { data: paymentRows }] = await Promise.all([
    supabaseAdmin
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
        customer_name,
        created_at,
        scan_logs ( scanned_at, result ),
        profiles ( name, email )
      `)
      .eq('id', id)
      .maybeSingle(),
    // referrer_id has no FK constraint (polymorphic), so query separately
    supabaseAdmin
      .from('rewards')
      .select('reward_amount, status')
      .eq('referrer_id', id),
    // payment carries what the customer actually paid + the discount breakdown
    supabaseAdmin
      .from('payments')
      .select('amount_cents, original_amount, discount_amount, final_amount, currency, status, referrer_type, processed_at, created_at')
      .eq('pass_id', id)
      .order('created_at', { ascending: false }),
  ]);

  if (error) throw error;
  if (!row) return null;

  const liveStatus = computeLiveStatus(row.status, row.expiration_date);

  const activeRewards      = (rewardRows || []).filter((r) => r.status !== 'Invalid');
  const total_referrals    = activeRewards.length;
  const total_credit_cents = Math.round(activeRewards.reduce((s, r) => s + (r.reward_amount ?? 0), 0) * 100);

  const scanLogs      = row.scan_logs || [];
  const scan_count    = scanLogs.length;
  const last_scanned_at = scanLogs.length
    ? scanLogs.reduce((latest, s) =>
        s.scanned_at > latest ? s.scanned_at : latest,
        scanLogs[0].scanned_at)
    : null;

  // ── Purchase amount (what the customer paid) ─────────────────────────────
  const payment = (paymentRows || [])[0] || null;
  const toCents = (v) => (v == null ? null : Math.round(Number(v) * 100));
  const purchase = payment
    ? {
        amount_cents:   payment.amount_cents ?? toCents(payment.final_amount),
        original_cents: toCents(payment.original_amount),
        discount_cents: toCents(payment.discount_amount),
        currency:       payment.currency ?? 'EUR',
        status:         payment.status ?? null,
        paid_at:        payment.processed_at ?? payment.created_at ?? null,
      }
    : null;

  // ── Referral source (who drove this purchase) ────────────────────────────
  const referral_source = await resolveReferralSource({
    referred_by_pass_id: row.referred_by_pass_id,
    partner_id:          row.partner_id,
  });

  return {
    id:                   row.id,
    pass_id:              row.pass_id,
    pass_type:            row.pass_type,
    status:               liveStatus,
    activation_date:      row.activation_date,
    expiration_date:      row.expiration_date,
    referral_link:        row.referral_link,
    referred_by_pass_id:  row.referred_by_pass_id,
    created_at:           row.created_at,
    customer_name:        row.profiles?.name  ?? row.customer_name ?? null,
    customer_email:       row.profiles?.email ?? null,
    price_cents:          row.price_cents ?? null,
    purchase_amount_cents: purchase?.amount_cents ?? null,
    purchase,
    referral_source,
    total_referrals,
    total_credit_cents,
    scan_count,
    last_scanned_at,
  };
}

/**
 * Resolves the referral source for a pass.
 * Returns `{ type, ... }` or null when the purchase was direct.
 *   - `type: 'customer'` → referred by another customer's pass (referral link)
 *   - `type: 'partner'`  → referred by a partner (partner link)
 */
export async function resolveReferralSource({ referred_by_pass_id, partner_id }) {
  if (referred_by_pass_id) {
    const { data: refPass } = await supabaseAdmin
      .from('passes')
      .select('pass_id, customer_name, profiles ( name )')
      .eq('id', referred_by_pass_id)
      .maybeSingle();
    return {
      type:    'customer',
      pass_id: refPass?.pass_id ?? null,
      name:    refPass?.profiles?.name ?? refPass?.customer_name ?? null,
    };
  }
  if (partner_id) {
    const { data: partner } = await supabaseAdmin
      .from('partners')
      .select('name, referral_code')
      .eq('id', partner_id)
      .maybeSingle();
    return {
      type:          'partner',
      name:          partner?.name ?? null,
      referral_code: partner?.referral_code ?? null,
    };
  }
  return null;
}
