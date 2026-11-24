import supabaseAdmin from '../config/supabaseAdmin.js';

const LOCATION_WITH_DEALS_SELECT = `
  id, name, slug, active, city:cities(name, area:areas(slug)), category,
  main_category:main_categories(slug),
  primary_label:category_labels!primary_label_id(name),
  location_secondary_labels(label:category_labels(name)),
  deals(*)
`;

// Benefits are just active deals, surfaced flat across all locations instead
// of nested under a single one. Filtered/shaped in the controller.
// Keeps the raw `city`/`main_category`/label joins (needed by the matching
// service) alongside a flat `city_name` for display.
export const getActiveLocationsWithDeals = async () => {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select(LOCATION_WITH_DEALS_SELECT)
    .eq('active', true)
    .eq('deals.active', true);

  if (error) throw error;
  return (data ?? []).map((loc) => ({ ...loc, city_name: loc.city?.name ?? null }));
};

export const getFeaturedBenefitId = async () => {
  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .select('value')
    .eq('key', 'featured_benefit_id')
    .single();

  if (error) throw error;
  const v = data?.value;
  return (v && v !== 'null') ? v : null;
};
