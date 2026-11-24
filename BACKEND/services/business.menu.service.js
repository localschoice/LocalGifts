/**
 * services/business.menu.service.js
 *
 * Data layer for the lg_menu_items table. Every write is scoped through
 * a location owned by the calling partner — callers must resolve the
 * location with assertOwnedLocation() first so a partner can never
 * touch another partner's menu, even across their own multiple locations.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const ITEM_SELECT = 'id, location_id, category, name_nl, name_en, description_nl, description_en, price, image_url, active, sort_order, created_at, updated_at';

/**
 * @returns {Promise<object|null>} the location row if owned by this partner, else null
 */
export async function assertOwnedLocation(locationId, partnerId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .eq('id', locationId)
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// ---------- read ----------

export async function listMenuItems(locationId) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .select(ITEM_SELECT)
    .eq('location_id', locationId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function getMenuItem(itemId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .select(ITEM_SELECT)
    .eq('id', itemId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// ---------- write ----------

export async function createMenuItem(locationId, fields) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .insert({ ...fields, location_id: locationId })
    .select(ITEM_SELECT)
    .single();

  if (error) throw error;
  return data;
}

export async function updateMenuItem(itemId, locationId, fields) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .update(fields)
    .eq('id', itemId)
    .eq('location_id', locationId)
    .select(ITEM_SELECT)
    .single();

  if (error) throw error;
  return data;
}

export async function toggleMenuItem(itemId, locationId) {
  // Flip active in a single round-trip using a raw update that reads
  // the current value from the row itself.
  const { data: current, error: fetchErr } = await supabaseAdmin
    .from('lg_menu_items')
    .select('active')
    .eq('id', itemId)
    .eq('location_id', locationId)
    .single();

  if (fetchErr) throw fetchErr;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .update({ active: !current.active })
    .eq('id', itemId)
    .eq('location_id', locationId)
    .select(ITEM_SELECT)
    .single();

  if (error) throw error;
  return data;
}

export async function deleteMenuItem(itemId, locationId) {
  const { error } = await supabaseAdmin
    .from('lg_menu_items')
    .delete()
    .eq('id', itemId)
    .eq('location_id', locationId);

  if (error) throw error;
}

// ---------- image ----------

export async function setMenuItemImageUrl(itemId, locationId, imageUrl) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .update({ image_url: imageUrl })
    .eq('id', itemId)
    .eq('location_id', locationId)
    .select(ITEM_SELECT)
    .single();

  if (error) throw error;
  return data;
}

// ---------- public (customer page) ----------

/**
 * A4: lg_menu_items no longer reaches the public (see lg.menu.service.js); this and locationHasMenu are kept only for scripts.
 * Returns all ACTIVE items for a location, ordered by category then sort_order.
 */
export async function listPublicMenuItems(locationId) {
  const { data, error } = await supabaseAdmin
    .from('lg_menu_items')
    .select(ITEM_SELECT)
    .eq('location_id', locationId)
    .eq('active', true)
    .order('category', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

/**
 * Returns true if the location has at least one active menu item.
 * Used by getLgLocationPage to decide whether to show the Menu card.
 */
export async function locationHasMenu(locationId) {
  const { count, error } = await supabaseAdmin
    .from('lg_menu_items')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', locationId)
    .eq('active', true);

  if (error) throw error;
  return (count ?? 0) > 0;
}
