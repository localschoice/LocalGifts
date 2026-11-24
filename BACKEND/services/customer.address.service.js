/**
 * services/customer.address.service.js
 *
 * Data layer for:
 *  - active_addresses  — the address currently "in use" app-wide, one row
 *    per customer, replaced wholesale on each PUT, cleared on logout.
 *  - saved_addresses   — named addresses under My LC → Address settings.
 *
 * See 05_LC_Address_Requirements_NL_EN.pdf (v1.0, 5 Aug 2026).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { LABEL_TYPE_SORT_ORDER } from '../constants/address.js';

const ADDRESS_COLUMNS = `source, latitude, longitude, formatted_address, street, house_number,
  addition, postal_code, city, country_code, confirmed, confirmed_at`;

function toActiveAddressDto(row) {
  if (!row) return null;
  return {
    source:            row.source,
    latitude:          row.latitude,
    longitude:         row.longitude,
    formattedAddress:  row.formatted_address,
    street:            row.street,
    houseNumber:       row.house_number,
    addition:          row.addition,
    postalCode:        row.postal_code,
    city:              row.city,
    countryCode:       row.country_code,
    confirmed:         row.confirmed,
    confirmedAt:       row.confirmed_at,
  };
}

function toSavedAddressDto(row) {
  if (!row) return null;
  return {
    id:                row.id,
    labelType:         row.label_type,
    customLabel:       row.custom_label,
    source:            row.source,
    latitude:          row.latitude,
    longitude:         row.longitude,
    formattedAddress:  row.formatted_address,
    street:            row.street,
    houseNumber:       row.house_number,
    addition:          row.addition,
    postalCode:        row.postal_code,
    city:              row.city,
    countryCode:       row.country_code,
    confirmed:         row.confirmed,
    confirmedAt:       row.confirmed_at,
    isDefault:         row.is_default,
    createdAt:         row.created_at,
    updatedAt:         row.updated_at,
  };
}

// camelCase Address field -> snake_case column, shared by both tables.
const ADDRESS_FIELD_MAP = {
  source:           'source',
  latitude:         'latitude',
  longitude:        'longitude',
  formattedAddress: 'formatted_address',
  street:           'street',
  houseNumber:      'house_number',
  addition:         'addition',
  postalCode:       'postal_code',
  city:             'city',
  countryCode:      'country_code',
  confirmed:        'confirmed',
  confirmedAt:      'confirmed_at',
};

function addressFieldsToRow(address) {
  const row = {};
  for (const [camel, snake] of Object.entries(ADDRESS_FIELD_MAP)) {
    row[snake] = address[camel] ?? null;
  }
  return row;
}

// Same mapping, but only carries over fields actually present on `address`
// (vs. addressFieldsToRow's default-to-null) — used for partial PATCH.
function presentAddressFieldsToRow(address) {
  const row = {};
  for (const [camel, snake] of Object.entries(ADDRESS_FIELD_MAP)) {
    if (address[camel] !== undefined) row[snake] = address[camel];
  }
  return row;
}

// ─── Active address ────────────────────────────────────────────────────────

export async function getActiveAddress(customerId) {
  const { data, error } = await supabaseAdmin
    .from('active_addresses')
    .select(ADDRESS_COLUMNS)
    .eq('customer_id', customerId)
    .maybeSingle();

  if (error) throw error;
  return toActiveAddressDto(data);
}

/**
 * Replaces the customer's active address wholesale. Called once on confirm
 * of a detected/edited address, and again whenever a different saved
 * address is picked as active.
 */
export async function setActiveAddress(customerId, address) {
  const { data, error } = await supabaseAdmin
    .from('active_addresses')
    .upsert(
      { customer_id: customerId, ...addressFieldsToRow(address), updated_at: new Date().toISOString() },
      { onConflict: 'customer_id' },
    )
    .select(ADDRESS_COLUMNS)
    .single();

  if (error) throw error;
  return toActiveAddressDto(data);
}

/**
 * Called on sign-out per the privacy rule ("clear session-only
 * active-address data on logout"). Saved addresses are untouched.
 */
export async function clearActiveAddress(customerId) {
  const { error } = await supabaseAdmin
    .from('active_addresses')
    .delete()
    .eq('customer_id', customerId);

  if (error) throw error;
}

// ─── Saved addresses ────────────────────────────────────────────────────────

function sortSavedAddresses(rows) {
  return [...rows].sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    const orderA = LABEL_TYPE_SORT_ORDER[a.label_type] ?? 99;
    const orderB = LABEL_TYPE_SORT_ORDER[b.label_type] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    return new Date(a.created_at) - new Date(b.created_at);
  });
}

export async function listSavedAddresses(customerId) {
  const { data, error } = await supabaseAdmin
    .from('saved_addresses')
    .select('*')
    .eq('customer_id', customerId);

  if (error) throw error;
  return sortSavedAddresses(data ?? []).map(toSavedAddressDto);
}

async function unsetOtherDefaults(customerId, exceptId) {
  let query = supabaseAdmin
    .from('saved_addresses')
    .update({ is_default: false, updated_at: new Date().toISOString() })
    .eq('customer_id', customerId)
    .eq('is_default', true);

  if (exceptId) query = query.neq('id', exceptId);

  const { error } = await query;
  if (error) throw error;
}

export async function createSavedAddress(customerId, { labelType, customLabel, isDefault, ...address }) {
  // Unset any existing default first — the DB partial unique index would
  // otherwise reject the insert if this one is also flagged as default.
  if (isDefault) await unsetOtherDefaults(customerId, null);

  const { data, error } = await supabaseAdmin
    .from('saved_addresses')
    .insert({
      customer_id: customerId,
      label_type: labelType,
      custom_label: customLabel ?? null,
      is_default: Boolean(isDefault),
      ...addressFieldsToRow(address),
    })
    .select('*')
    .single();

  if (error) throw error;
  return toSavedAddressDto(data);
}

export async function getSavedAddress(customerId, id) {
  const { data, error } = await supabaseAdmin
    .from('saved_addresses')
    .select('*')
    .eq('customer_id', customerId)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return toSavedAddressDto(data);
}

export async function updateSavedAddress(customerId, id, updates) {
  const { labelType, customLabel, isDefault, ...address } = updates;

  if (isDefault === true) await unsetOtherDefaults(customerId, id);

  const row = presentAddressFieldsToRow(address);
  if (labelType !== undefined) row.label_type = labelType;
  if (customLabel !== undefined) row.custom_label = customLabel;
  if (isDefault !== undefined) row.is_default = isDefault;
  row.updated_at = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from('saved_addresses')
    .update(row)
    .eq('customer_id', customerId)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  return toSavedAddressDto(data);
}

export async function deleteSavedAddress(customerId, id) {
  const { error } = await supabaseAdmin
    .from('saved_addresses')
    .delete()
    .eq('customer_id', customerId)
    .eq('id', id);

  if (error) throw error;
}
