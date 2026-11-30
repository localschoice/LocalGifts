import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabasePaging.js';
import { clearRegionsCache } from './lg.regions.service.js';

const DIACRITICS_RE = new RegExp('[\\u0300-\\u036f]', 'g');
const slugify = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

// Every place (migration 252 holds ~1600, more than PostgREST's 1000-row page), sorted by region, then name.
export const getAll = async ({ area_id } = {}) => {
  const rows = await fetchAllRows(() => {
    let query = supabaseAdmin.from('cities').select('*');
    if (area_id) query = query.eq('area_id', area_id);
    return query;
  });
  return rows.sort((a, b) => String(a.area_id).localeCompare(String(b.area_id)) || String(a.name).localeCompare(String(b.name), 'nl'));
};

// `municipality` (migration 252) is only written when given, so this keeps working before 252 is applied.
const placeFields = ({ name, area_id, coordinates, municipality }) => ({
  name,
  slug: slugify(name),
  area_id,
  coordinates: coordinates ?? null,
  ...(municipality !== undefined ? { municipality: municipality?.trim() || null } : {}),
});

export const create = async (fields) => {
  const { data, error } = await supabaseAdmin
    .from('cities')
    .insert(placeFields(fields))
    .select()
    .single();

  if (error) throw error;
  clearRegionsCache();
  return data;
};

export const update = async (id, fields) => {
  const { data, error } = await supabaseAdmin
    .from('cities')
    .update(placeFields(fields))
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  clearRegionsCache();
  return data;
};

export const toggle = async (id) => {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('cities')
    .select('is_active')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('cities')
    .update({ is_active: !current.is_active })
    .eq('id', id)
    .select('id, is_active')
    .single();

  if (error) throw error;
  clearRegionsCache();
  return data;
};

export const remove = async (id) => {
  const { error } = await supabaseAdmin
    .from('cities')
    .delete()
    .eq('id', id);

  if (error) throw error;
  clearRegionsCache();
};
