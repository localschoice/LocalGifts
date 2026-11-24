import supabaseAdmin from '../config/supabaseAdmin.js';

export const getFeatured = async () => {
  const { data: setting, error: settingError } = await supabaseAdmin
    .from('site_settings')
    .select('value, updated_at, updated_by')
    .eq('key', 'featured_location_id')
    .single();

  if (settingError) throw settingError;

  const locationId = (setting?.value && setting.value !== 'null') ? setting.value : null;

  if (!locationId) {
    return { location_id: null, location: null, updated_at: setting?.updated_at, updated_by: setting?.updated_by };
  }

  const { data: location, error: locError } = await supabaseAdmin
    .from('locations')
    .select('id, slug, name, category, city:cities(name), address, images, active')
    .eq('id', locationId)
    .maybeSingle();

  if (locError) throw locError;

  return {
    location_id: locationId,
    location: location ? { ...location, city: location.city?.name ?? null } : null,
    updated_at: setting?.updated_at,
    updated_by: setting?.updated_by,
  };
};

export const setFeatured = async (locationId, adminEmail) => {
  // Verify the location exists and is active
  const { data: location, error: locError } = await supabaseAdmin
    .from('locations')
    .select('id, slug, name, category, city:cities(name), address, images, active')
    .eq('id', locationId)
    .eq('active', true)
    .maybeSingle();

  if (locError) throw locError;
  if (!location) return { error: 'Location not found or inactive', status: 404 };

  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert(
      { key: 'featured_location_id', value: locationId, updated_by: adminEmail },
      { onConflict: 'key' }
    );

  if (error) throw error;

  return { location_id: locationId, location: { ...location, city: location.city?.name ?? null } };
};

export const clearFeatured = async (adminEmail) => {
  // Store JSON null ('null') not JS null — the value column is NOT NULL.
  // getFeatured already treats falsy value as "no selection".
  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert(
      { key: 'featured_location_id', value: 'null', updated_by: adminEmail },
      { onConflict: 'key' }
    );

  if (error) throw error;
  return { location_id: null, location: null };
};
