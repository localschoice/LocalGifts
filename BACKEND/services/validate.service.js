/**
 * services/validate.service.js
 *
 * Data layer for the public QR-scan validation endpoint.
 *
 * Used by: GET /api/validate/:pass_id — scanned by venue staff
 *
 * Two responsibilities:
 *   1. getPassById()    — fetch pass row by public pass_id
 *   2. logScan()        — insert a row into scan_logs after every scan attempt
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Fetches a pass record by its public pass_id string.
 * Also selects the internal uuid `id` — required for scan_logs FK.
 *
 * @param {string} pass_id - The 12-char nanoid public identifier
 * @returns {Promise<object|null>} Pass row or null if not found
 * @throws {Error} On Supabase query failure
 */
export async function getPassById(pass_id) {
  const { data, error } = await supabaseAdmin
    .from('passes')
    .select(`
      id,
      pass_id,
      pass_type,
      status,
      activation_date,
      expiration_date,
      customer_name,
      customer_id
    `)
    .eq('pass_id', pass_id)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Resolves a scan_token to location name + city for the scan page header.
 * Returns null if the token is unknown — frontend shows an error screen.
 *
 * @param {string} scan_token
 * @returns {Promise<{ id: string, name: string, city: string }|null>}
 */
export async function getScanLocationByToken(scan_token) {
  if (!scan_token) return null;

  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, city:cities(name)')
    .eq('scan_token', scan_token)
    .maybeSingle();

  if (error) {
    console.error('[validate.service] getScanLocationByToken error:', error.message);
    return null;
  }
  return data ? { ...data, city: data.city?.name ?? null } : null;
}

/**
 * Resolves a scan_token to the location row (id + partner_id).
 * Returns null if the token is unknown — scan still proceeds anonymously.
 *
 * @param {string} scan_token
 * @returns {Promise<{ id: string, partner_id: string|null }|null>}
 */
export async function getLocationByScanToken(scan_token) {
  if (!scan_token) return null;

  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .eq('scan_token', scan_token)
    .maybeSingle();

  if (error) {
    console.error('[validate.service] getLocationByScanToken error:', error.message);
    return null;
  }
  return data ?? null;
}

/**
 * Inserts a scan log record.
 * Called after every scan — regardless of result.
 *
 * @param {string} passUuid - passes.id (internal uuid, FK)
 * @param {object} opts
 * @param {string} opts.result           - 'Active' | 'Expired' | 'Invalid'
 * @param {string} [opts.pass_public_id] - public nanoid shown in the UI
 * @param {string} [opts.pass_type]      - 3days / 3weeks / 3months / 1year
 * @param {string} [opts.customer_name]  - denormalized customer name
 * @param {string} [opts.customer_id]    - profiles.id for click-through
 * @param {string} [opts.reason]         - human-readable failure reason
 * @param {string} [opts.location_id]    - locations.id resolved from scan_token
 * @param {string} [opts.vendor_id]      - partners.id of the scanning vendor
 * @param {string} [opts.device]         - friendly UA string e.g. "iPhone / Safari"
 * @returns {Promise<string|null>} the inserted scan_logs.id, or null on failure
 */
export async function logScan(passUuid, {
  result,
  pass_public_id,
  pass_type,
  customer_name,
  customer_id,
  reason,
  location_id,
  vendor_id,
  device,
}) {
  const { data, error } = await supabaseAdmin
    .from('scan_logs')
    .insert({
      pass_id:        passUuid,
      scanned_at:     new Date().toISOString(),
      result,
      pass_public_id: pass_public_id ?? null,
      pass_type:      pass_type      ?? null,
      customer_name:  customer_name  ?? null,
      customer_id:    customer_id    ?? null,
      reason:         reason         ?? null,
      location_id:    location_id    ?? null,
      vendor_id:      vendor_id      ?? null,
      device:         device         ?? null,
    })
    .select('id')
    .single();

  // Never let a logging failure break the validation response
  if (error) {
    console.error('[validate.service] logScan error:', error.message);
    return null;
  }
  return data.id;
}
