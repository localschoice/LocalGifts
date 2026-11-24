/**
 * services/admin.deal-usages.service.js
 *
 * Data layer for the admin Benefit Usage review page.
 *
 * Filters:
 *   location_id — filter to a specific location
 *   vendor_id   — filter to a specific partner/vendor
 *   deal_type   — 'Direct Benefit' | 'Loyalty Reward' | 'Spend & Unlock'
 *   date_from   — ISO string; used_at >= date_from
 *   date_to     — ISO string; used_at <= date_to
 *   page, limit — pagination
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

export async function getAdminDealUsages({
  location_id,
  vendor_id,
  deal_type,
  date_from,
  date_to,
  page  = 1,
  limit = 20,
} = {}) {
  let query = supabaseAdmin
    .from('deal_usages')
    .select(`
      id,
      used_at,
      deal_id,
      deal_title,
      deal_type,
      pass_public_id,
      pass_type,
      customer_name,
      customer_id,
      device,
      location_id,
      vendor_id,
      scan_log_id,
      locations ( id, name ),
      partners  ( id, name )
    `, { count: 'exact' })
    .order('used_at', { ascending: false });

  if (location_id) query = query.eq('location_id', location_id);
  if (vendor_id)   query = query.eq('vendor_id',   vendor_id);
  if (deal_type)   query = query.eq('deal_type',   deal_type);
  if (date_from)   query = query.gte('used_at', date_from);
  if (date_to)     query = query.lte('used_at', date_to);

  const offset = (page - 1) * limit;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw error;

  const rows = (data ?? []).map((u) => ({
    id:            u.id,
    used_at:       u.used_at,
    deal_id:       u.deal_id,
    deal_title:    u.deal_title,
    deal_type:     u.deal_type     ?? null,
    pass_public_id: u.pass_public_id ?? null,
    pass_type:     u.pass_type     ?? null,
    customer_name: u.customer_name ?? null,
    customer_id:   u.customer_id   ?? null,
    device:        u.device        ?? null,
    scan_log_id:   u.scan_log_id   ?? null,
    location_id:   u.location_id,
    location_name: u.locations?.name ?? null,
    vendor_id:     u.vendor_id     ?? null,
    vendor_name:   u.partners?.name  ?? null,
  }));

  return { data: rows, total: count ?? rows.length, page, limit };
}
