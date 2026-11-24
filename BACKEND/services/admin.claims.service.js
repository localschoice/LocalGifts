/**
 * services/admin.claims.service.js
 *
 * Paginated full claim history for the admin panel.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const PAGE_SIZE = 50;

export async function getAdminClaims({
  status,
  vendor_id,
  location_id,
  date_from,
  date_to,
  page = 1,
} = {}) {
  const offset = (Number(page) - 1) * PAGE_SIZE;

  let query = supabaseAdmin
    .from('claims')
    .select(
      `id,
       deal_title, deal_type,
       location_name, vendor_name, location_id, vendor_id,
       customer_name, customer_id,
       pass_public_id, pass_type, pass_id,
       status, created_at, resolved_at`,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (status)      query = query.eq('status', status);
  if (vendor_id)   query = query.eq('vendor_id', vendor_id);
  if (location_id) query = query.eq('location_id', location_id);
  if (date_from)   query = query.gte('created_at', new Date(date_from).toISOString());
  if (date_to) {
    const end = new Date(date_to);
    end.setHours(23, 59, 59, 999);
    query = query.lte('created_at', end.toISOString());
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    claims:     data ?? [],
    total:      count ?? 0,
    page:       Number(page),
    page_size:  PAGE_SIZE,
    total_pages: Math.ceil((count ?? 0) / PAGE_SIZE),
  };
}
