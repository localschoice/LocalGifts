/**
 * services/business.service.js
 *
 * Data layer for authenticated Business OS endpoints (requirePartnerAuth).
 * All queries scoped to the calling partner's own id.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * @param {string} partnerId - partners.id (uuid), from req.partner
 * @returns {Promise<object[]>} locations bound to this partner
 */
export async function getPartnerLocations(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, city:cities(name), active, card_slogan_nl, card_slogan_en')
    .eq('partner_id', partnerId)
    .order('name', { ascending: true });

  if (error) throw error;

  return (data ?? []).map((loc) => ({ ...loc, city: loc.city?.name ?? null }));
}
