/**
 * services/business.settings.service.js
 *
 * Data layer for the Business OS "Settings" page (Account tab only —
 * business email, timezone, order module status, and the danger-zone
 * deactivate/reactivate actions). Ownership is checked by the caller via
 * business.profile.service.js#assertOwnedLocation, same convention as every
 * other business.*.service.js module.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { countActiveOrdersForLocation } from './order.service.js';

const SETTINGS_SELECT = 'id, name, timezone, pickup_available, delivery_available, active, deactivated_at';

function toSettingsShape(row, { activeOrdersCount, vendorEmail }) {
  return {
    id: row.id,
    // The vendor's own Supabase Auth login email (req.partner.email) — not
    // `locations.contact.email`, which is the *public* storefront contact
    // address a customer sees and has nothing to do with who's signed in.
    // Read-only here for that reason: changing it is an account-email
    // change, not a location edit.
    email: vendorEmail ?? null,
    timezone: row.timezone,
    order_module_enabled: !!(row.pickup_available || row.delivery_available),
    active: row.active,
    deactivated_at: row.deactivated_at,
    active_orders_count: activeOrdersCount,
  };
}

export async function getSettings(locationId, vendorEmail) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select(SETTINGS_SELECT)
    .eq('id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const activeOrdersCount = await countActiveOrdersForLocation(locationId);
  return toSettingsShape(data, { activeOrdersCount, vendorEmail });
}

// Only `timezone` is editable from this form — email is the vendor's
// account login (see getSettings above), not a location field.
export async function updateSettings(locationId, vendorEmail, { timezone }) {
  if (timezone !== undefined && timezone !== null) {
    const { error } = await supabaseAdmin.from('locations').update({ timezone }).eq('id', locationId);
    if (error) throw error;
  }

  return getSettings(locationId, vendorEmail);
}

export async function deactivateLocation(locationId, vendorEmail) {
  const { error } = await supabaseAdmin
    .from('locations')
    .update({ active: false, deactivated_at: new Date().toISOString() })
    .eq('id', locationId);
  if (error) throw error;
  return getSettings(locationId, vendorEmail);
}

export async function reactivateLocation(locationId, vendorEmail) {
  const { error } = await supabaseAdmin
    .from('locations')
    .update({ active: true, deactivated_at: null })
    .eq('id', locationId);
  if (error) throw error;
  return getSettings(locationId, vendorEmail);
}
