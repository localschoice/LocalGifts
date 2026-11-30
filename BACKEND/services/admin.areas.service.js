import supabaseAdmin from '../config/supabaseAdmin.js';
import { clearRegionsCache } from './lg.regions.service.js';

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

// Migration 252: a region has an NL and an EN name (`name` = the NL name, what Locals Choice shows). name_nl / name_en are only written
// when given, so this keeps working before 252 is applied. The slug is set once on create and never changed afterwards: LC's live area
// and other references use it.
const nameFields = ({ name, name_nl, name_en }) => {
  const nl = (name_nl ?? name ?? '').trim();
  const out = { name: nl };
  if (name_nl !== undefined) out.name_nl = nl;
  if (name_en !== undefined) out.name_en = (name_en ?? '').trim() || nl;
  return out;
};

export const create = async ({ name, name_nl, name_en, coordinates }) => {
  const fields = nameFields({ name, name_nl, name_en });
  const { data, error } = await supabaseAdmin
    .from('areas')
    .insert({ ...fields, slug: slugify(name_en || fields.name), is_active: false, coordinates: coordinates ?? null })
    .select()
    .single();

  if (error) throw error;
  clearRegionsCache();
  return data;
};

export const update = async (id, { name, name_nl, name_en, coordinates }) => {
  const { data, error } = await supabaseAdmin
    .from('areas')
    .update({ ...nameFields({ name, name_nl, name_en }), coordinates: coordinates ?? null })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  clearRegionsCache();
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
  clearRegionsCache(); // switching a region on makes it and its places selectable at once
  return data;
};

export const remove = async (id) => {
  const { error } = await supabaseAdmin
    .from('areas')
    .delete()
    .eq('id', id);

  if (error) throw error;
  clearRegionsCache();
};
