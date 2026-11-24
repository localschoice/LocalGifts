/**
 * services/offers.service.js
 *
 * Public, unauthenticated read of a location's Offer catalog (menu items,
 * retail, services, treatments, experiences). Uses the service-role client
 * (the public key has no table access since migration 200), so the "active
 * only" rules below are the actual enforcement layer — this file must filter
 * inactive offers, options and categories itself.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const OFFER_SELECT = `
  *,
  category:offer_categories(id, name_nl, name_en, active),
  main_category:main_categories(id, name, slug),
  offer_option_groups(
    id, name_nl, name_en, selection_type, is_required, min_select, max_select, sort_order,
    offer_options(id, name_nl, name_en, description_nl, description_en, price_delta, is_default, sort_order, active)
  )
`;

export const OFFER_STATUS_VALUES = ['all', 'orderable', 'public', 'available', 'unavailable', 'archived'];

function normalizeOffer(row) {
  if (!row) return row;
  const groups = (row.offer_option_groups ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((g) => ({
      ...g,
      options: (g.offer_options ?? [])
        .filter((o) => o.active)
        .sort((a, b) => a.sort_order - b.sort_order),
      offer_options: undefined,
    }));
  return {
    ...row,
    category: row.category?.active ? row.category : null,
    option_groups: groups,
    offer_option_groups: undefined,
  };
}

/**
 * @param {string} locationId
 * @param {{ status?: string, categoryId?: string, mainCategoryId?: string }} opts
 *   status:
 *     "all"         — every non-archived offer (default)
 *     "orderable"   — active && orderable (sellable via LC Order)
 *     "public"      — active && !orderable (shown on the profile, not orderable)
 *     "available"   — active && is_available
 *     "unavailable" — active && !is_available (temporarily out of stock)
 *     "archived"    — always returns [] here; archived offers are never public,
 *                     so this is a no-op filter kept for symmetry with the
 *                     Business OS admin view.
 */
export async function getOffersForLocation(locationId, { status = 'all', categoryId, mainCategoryId } = {}) {
  if (status === 'archived') return [];

  let query = supabaseAdmin.from('offers').select(OFFER_SELECT).eq('location_id', locationId);

  switch (status) {
    case 'orderable':
      query = query.eq('active', true).eq('orderable', true);
      break;
    case 'public':
      query = query.eq('active', true).eq('orderable', false);
      break;
    case 'available':
      query = query.eq('active', true).eq('is_available', true);
      break;
    case 'unavailable':
      query = query.eq('active', true).eq('is_available', false);
      break;
    case 'all':
    default:
      query = query.eq('active', true);
      break;
  }

  if (categoryId) query = query.eq('category_id', categoryId);
  if (mainCategoryId) query = query.eq('main_category_id', mainCategoryId);

  query = query.order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(normalizeOffer);
}
