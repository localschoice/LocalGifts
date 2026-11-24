/**
 * services/admin.scan-logs.service.js
 *
 * Data layer for the admin scan-log review endpoint.
 * Returns paginated scan_logs enriched with pass + customer info.
 *
 * Exports:
 *   getAdminScanLogs(opts)  → paginated list of scan log rows
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Fetches a paginated list of scan log entries for the admin panel.
 *
 * Filters:
 *   result     — 'Active' | 'Expired' | 'Invalid' | 'AlreadyScanned' | 'WrongVendor' | 'NotFound'
 *   pass_type  — '3days' | '3weeks' | '3months' | '1year'
 *   date_from  — ISO string; scanned_at >= date_from
 *   date_to    — ISO string; scanned_at <= date_to
 *   page, limit — pagination
 *
 * @param {object} opts
 * @param {string}  [opts.result]
 * @param {string}  [opts.pass_type]
 * @param {string}  [opts.date_from]
 * @param {string}  [opts.date_to]
 * @param {number}  [opts.page=1]
 * @param {number}  [opts.limit=20]
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }>}
 */
export async function getAdminScanLogs({ result, pass_type, date_from, date_to, source, page = 1, limit = 20 } = {}) {
  let query = supabaseAdmin
    .from('scan_logs')
    .select(`
      id,
      scanned_at,
      result,
      reason,
      pass_public_id,
      pass_type,
      customer_name,
      customer_id,
      pass_id,
      device,
      location_id,
      vendor_id,
      passes (
        id,
        pass_id,
        pass_type,
        profiles ( id, name, email )
      ),
      locations ( id, name ),
      partners  ( id, name )
    `, { count: 'exact' })
    .order('scanned_at', { ascending: false });

  if (result)            query = query.eq('result', result);
  if (pass_type)         query = query.eq('pass_type', pass_type);
  if (date_from)         query = query.gte('scanned_at', date_from);
  if (date_to)           query = query.lte('scanned_at', date_to);
  if (source === 'vendor')    query = query.not('vendor_id', 'is', null);
  if (source === 'anonymous') query = query.is('vendor_id', null);

  const offset = (page - 1) * limit;
  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw error;

  const rows = (data || []).map((log) => {
    // Fall back to joined pass/profile data for scan_logs written before migration 040
    const pass    = log.passes    ?? null;
    const profile = pass?.profiles ?? null;

    return {
      id:             log.id,
      scanned_at:     log.scanned_at,
      result:         log.result,
      reason:         log.reason ?? null,
      device:         log.device ?? null,

      // Pass identifiers — prefer denormalized, fall back to join
      pass_uuid:      log.pass_id,
      pass_public_id: log.pass_public_id ?? pass?.pass_id ?? null,
      pass_type:      log.pass_type      ?? pass?.pass_type ?? null,

      // Customer — prefer denormalized, fall back to join
      customer_name:  log.customer_name  ?? profile?.name  ?? null,
      customer_id:    log.customer_id    ?? profile?.id    ?? null,
      customer_email: profile?.email ?? null,

      // Vendor / location — resolved from scan_token at scan time
      location_id:    log.location_id ?? null,
      location_name:  log.locations?.name ?? null,
      vendor_id:      log.vendor_id ?? null,
      vendor_name:    log.partners?.name  ?? null,
    };
  });

  return { data: rows, total: count ?? rows.length, page, limit };
}
