import supabaseAdmin from '../config/supabaseAdmin.js';

export const getAreasWithCities = async () => {
  const { data: areas, error: areaError } = await supabaseAdmin
    .from('areas')
    .select('id, name, slug, is_active, coordinates')
    .order('name');

  if (areaError) throw areaError;

  const { data: cities, error: cityError } = await supabaseAdmin
    .from('cities')
    .select('id, name, slug, area_id, is_active, coordinates')
    .order('name');

  if (cityError) throw cityError;

  return (areas ?? []).map((area) => ({
    ...area,
    cities: (cities ?? []).filter((c) => c.area_id === area.id),
  }));
};
