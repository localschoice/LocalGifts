import supabaseAdmin from '../config/supabaseAdmin.js';

const DIACRITICS_RE = new RegExp('[\\u0300-\\u036f]', 'g');
const slugify = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const getAll = async () => {
  const { data, error } = await supabaseAdmin
    .from('areas')
    .select('*')
    .order('name');

  if (error) throw error;
  return data ?? [];
};

export const create = async ({ name, coordinates }) => {
  const { data, error } = await supabaseAdmin
    .from('areas')
    .insert({ name, slug: slugify(name), coordinates: coordinates ?? null })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const update = async (id, { name, coordinates }) => {
  const { data, error } = await supabaseAdmin
    .from('areas')
    .update({ name, slug: slugify(name), coordinates: coordinates ?? null })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const toggle = async (id) => {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('areas')
    .select('is_active')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('areas')
    .update({ is_active: !current.is_active })
    .eq('id', id)
    .select('id, is_active')
    .single();

  if (error) throw error;
  return data;
};

export const remove = async (id) => {
  const { error } = await supabaseAdmin
    .from('areas')
    .delete()
    .eq('id', id);

  if (error) throw error;
};
