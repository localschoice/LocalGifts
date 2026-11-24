import supabaseAdmin from '../config/supabaseAdmin.js';

const DEAL_SELECT = `
  id, title, action_type, visibility, valid_days, end_date, image_url, active, location_id,
  location:locations(id, name, city:cities(name), category, active)
`;

const mapDealCity = (deal) => deal && ({
  ...deal,
  location: deal.location ? { ...deal.location, city: deal.location.city?.name ?? null } : null,
});

// All active deals across active locations — the pool an admin picks a
// featured benefit from. Read-only; deals themselves are managed under
// Locations > Deals.
export const listEligibleBenefits = async () => {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select(DEAL_SELECT)
    .eq('active', true)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).filter((deal) => deal.location?.active).map(mapDealCity);
};

export const getFeatured = async () => {
  const { data: setting, error: settingError } = await supabaseAdmin
    .from('site_settings')
    .select('value, updated_at, updated_by')
    .eq('key', 'featured_benefit_id')
    .single();

  if (settingError) throw settingError;

  const dealId = (setting?.value && setting.value !== 'null') ? setting.value : null;

  if (!dealId) {
    return { benefit_id: null, benefit: null, updated_at: setting?.updated_at, updated_by: setting?.updated_by };
  }

  const { data: deal, error: dealError } = await supabaseAdmin
    .from('deals')
    .select(DEAL_SELECT)
    .eq('id', dealId)
    .maybeSingle();

  if (dealError) throw dealError;

  return {
    benefit_id: dealId,
    benefit: mapDealCity(deal) ?? null,
    updated_at: setting?.updated_at,
    updated_by: setting?.updated_by,
  };
};

export const setFeatured = async (dealId, adminEmail) => {
  const { data: deal, error: dealError } = await supabaseAdmin
    .from('deals')
    .select(DEAL_SELECT)
    .eq('id', dealId)
    .eq('active', true)
    .maybeSingle();

  if (dealError) throw dealError;
  if (!deal) return { error: 'Benefit not found or inactive', status: 404 };
  const mappedDeal = mapDealCity(deal);

  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert(
      { key: 'featured_benefit_id', value: dealId, updated_by: adminEmail },
      { onConflict: 'key' }
    );

  if (error) throw error;

  return { benefit_id: dealId, benefit: mappedDeal };
};

export const clearFeatured = async (adminEmail) => {
  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert(
      { key: 'featured_benefit_id', value: 'null', updated_by: adminEmail },
      { onConflict: 'key' }
    );

  if (error) throw error;
  return { benefit_id: null, benefit: null };
};
