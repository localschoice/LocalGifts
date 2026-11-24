import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Fetch all LG CMS rows for the requested locale (optionally filtered by key
 * prefix) and build a flat key→value map. 
 *
 * Returns: { [key: string]: string }
 */
export const getAllLgContent = async (locale, prefix) => {
  let query = supabaseAdmin
    .from('lg_cms_content')
    .select('key, value')
    .eq('locale', locale);

  if (prefix) {
    query = query.or(`key.like.${prefix}.%,key.eq.${prefix}`);
  }

  const { data, error } = await query;

  if (error) throw error;

  const result = {};
  for (const row of data) {
    result[row.key] = row.value;
  }

  return result;
};

/**
 * Fetch a single LG CMS key for the exact requested locale.
 */
export const getOneLgContent = async (key, locale) => {
  const { data, error } = await supabaseAdmin
    .from('lg_cms_content')
    .select('key, locale, value, content_type, updated_at')
    .eq('key', key)
    .eq('locale', locale)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    key:          data.key,
    locale:       data.locale,
    value:        data.value,
    content_type: data.content_type,
    updated_at:   data.updated_at,
  };
};
