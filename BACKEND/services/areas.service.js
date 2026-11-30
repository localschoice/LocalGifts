import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

const missingColumn = (error) => error && (error.code === '42703' || /column .* does not exist|schema cache/i.test(error.message ?? ''));

// GET /api/areas (Locals Choice + LocalGifts). Migration 252 adds name_nl / name_en (areas) and municipality / province (cities); before it
// is applied the old columns are read. Cities are read in pages: the nationwide place list is larger than PostgREST's 1000-row limit.
async function selectAll(table, full, basic, order) {
  let rows;
  try {
    rows = await fetchAllRows(() => supabaseAdmin.from(table).select(full));
  } catch (error) {
    if (!missingColumn(error)) throw error;
    rows = await fetchAllRows(() => supabaseAdmin.from(table).select(basic));
  }
  return rows.sort(order);
}

const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'nl');

export const getAreasWithCities = async () => {
  const [areas, cities] = await Promise.all([
    selectAll('areas', 'id, name, name_nl, name_en, slug, is_active, coordinates', 'id, name, slug, is_active, coordinates', byName),
    selectAll('cities', 'id, name, slug, area_id, is_active, coordinates, municipality', 'id, name, slug, area_id, is_active, coordinates', byName),
  ]);

  const byArea = new Map();
  for (const c of cities) {
    if (!byArea.has(c.area_id)) byArea.set(c.area_id, []);
    byArea.get(c.area_id).push(c);
  }
  return areas.map((area) => ({ ...area, cities: byArea.get(area.id) ?? [] }));
};
