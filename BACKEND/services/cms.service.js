import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * Fetch all CMS rows for the requested locale (optionally filtered by key
 * prefix) and build a flat key→value map. No cross-locale fallback — a key
 * only appears in the result if that exact locale's row exists. The frontend
 * (useCmsPage) already carries its own English fallback text for any key
 * that's missing here, so there's no need to guess with another locale's copy.
 *
 * Returns: { [key: string]: string }
 */
export const getAllContent = async (locale, prefix) => {
  let query = supabaseAdmin
    .from('cms_content')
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
 * Fetch a single CMS key for the exact requested locale.
 * Returns the row object or null if that locale has no row for this key.
 */
export const getOneContent = async (key, locale) => {
  const { data, error } = await supabaseAdmin
    .from('cms_content')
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
