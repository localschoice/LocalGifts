/**
 * services/business.locationCategories.service.js
 *
 * Shared by the business Menu form and the business Gift wizard's "Can be
 * used for" field: a location's own SUBcategories (category_labels) under
 * its already-assigned main category (locations.main_category_id) — a
 * business never picks its main category on either form, only which of
 * its own subcategories a given item/Gift belongs to.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Returns [] when the location has no main_category_id assigned
 * (self-registered businesses never get one set automatically, see
 * business.onboarding.service.js) or has no active subcategories yet —
 * callers fall back to a hardcoded list in that case.
 */
export async function getLocationSubcategoryOptions(locationId) {
  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations')
    .select('main_category_id')
    .eq('id', locationId)
    .maybeSingle();

  if (locationError) throw locationError;
  if (!location?.main_category_id) {
    const { data: allLabels, error: labelsError } = await supabaseAdmin
      .from('category_labels')
      .select('id, name, main_category:main_categories(name)')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (labelsError) throw labelsError;
    return (allLabels ?? []).map((l) => ({
      id: l.id,
      name: l.main_category?.name ? `${l.main_category.name} - ${l.name}` : l.name,
    }));
  }

  const { data, error } = await supabaseAdmin
    .from('category_labels')
    .select('id, name')
    .eq('main_category_id', location.main_category_id)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });

  if (error) throw error;
  return data ?? [];
}
