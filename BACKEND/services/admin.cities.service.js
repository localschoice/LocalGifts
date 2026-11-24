import supabaseAdmin from '../config/supabaseAdmin.js';

const DIACRITICS_RE = new RegExp('[\\u0300-\\u036f]', 'g');
const slugify = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const getAll = async ({ area_id } = {}) => {
  let query = supabaseAdmin
    .from('cities')
    .select('*')
    .order('area_id')
    .order('name');

  if (area_id) {
    query = query.eq('area_id', area_id);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
};

export const create = async ({ name, area_id, coordinates }) => {
  const { data, error } = await supabaseAdmin
    .from('cities')
    .insert({ name, slug: slugify(name), area_id, coordinates: coordinates ?? null })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const update = async (id, { name, area_id, coordinates }) => {
  const { data, error } = await supabaseAdmin
    .from('cities')
    .update({ name, slug: slugify(name), area_id, coordinates: coordinates ?? null })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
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
  return data;
};

export const remove = async (id) => {
  const { error } = await supabaseAdmin
    .from('cities')
    .delete()
    .eq('id', id);

  if (error) throw error;
};
