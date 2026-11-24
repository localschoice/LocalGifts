/**
 * services/locations.tags.service.js
 *
 * Keeps locations.dietary_tags in sync with the allergen/dietary tags on
 * that location's own offers. Recomputed at write time (service-layer, not
 * a DB trigger, not a nightly job) whenever an offer is created, updated,
 * deleted, or toggled active — see the 4 call sites in
 * business.offers.service.js. This is the only writer of dietary_tags;
 * nothing else (partner Profile PATCH, admin update) may set it directly.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Re-aggregates `location.dietary_tags` from the allergen_tags of all
 * currently-active offers at that location, and persists it.
 * @param {string} locationId
 * @returns {Promise<string[]>} the recomputed, sorted dietary_tags
 */
export async function recomputeDietaryTags(locationId) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .select('allergen_tags')
    .eq('location_id', locationId)
    .eq('active', true); // archived offers shouldn't keep tagging the venue

  if (error) throw error;

  const tags = new Set();
  for (const row of data ?? []) {
    for (const tag of row.allergen_tags ?? []) {
      // Lowercase-normalize only on the rolled-up location column — offers
      // keep whatever case was entered — so "Halal"/"halal" don't fragment
      // the location-level filter.
      const normalized = String(tag).trim().toLowerCase();
      if (normalized) tags.add(normalized);
    }
  }

  const dietary_tags = [...tags].sort();

  const { error: updateError } = await supabaseAdmin
    .from('locations')
    .update({ dietary_tags })
    .eq('id', locationId);
  if (updateError) throw updateError;

  return dietary_tags;
}
