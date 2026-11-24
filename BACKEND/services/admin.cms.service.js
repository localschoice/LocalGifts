/**
 * services/admin.cms.service.js
 *
 * Data layer for admin CMS management endpoints.
 * All queries use the service role client (bypasses RLS).
 *
 * Exports:
 *   getAdminContent(opts)            → full rows for admin editor view
 *   keyExists(key)                   → boolean — key present in any locale
 *   getMaxLength(key)                → max_length for a given key (or null)
 *   upsertOne({ key, locale, value, adminEmail })  → updated row
 *   upsertMany(updates, adminEmail)  → count of upserted rows
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const ALL_FIELDS = 'id, key, locale, value, content_type, max_length, updated_at, updated_by';

// ─── List ─────────────────────────────────────────────────────────────────────

export async function getAdminContent({ locale, prefix }) {
  let query = supabaseAdmin
    .from('cms_content')
    .select(ALL_FIELDS)
    .eq('locale', locale)
    .order('key', { ascending: true });

  if (prefix) {
    query = query.or(`key.like.${prefix}.%,key.eq.${prefix}`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * Returns { content_type, max_length } for a key from any existing locale row.
 * Both fields are locale-independent (same value across all locales for a key).
 * Returns null if the key is not found.
 */
export async function getKeyMeta(key) {
  const { data, error } = await supabaseAdmin
    .from('cms_content')
    .select('content_type, max_length')
    .eq('key', key)
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;   // { content_type, max_length } | null
}

// ─── Single upsert ────────────────────────────────────────────────────────────

export async function upsertOne({ key, locale, value, adminEmail }) {
  // content_type and max_length must be included so an INSERT into a new locale
  // row satisfies the NOT NULL constraint on content_type.
  const meta = await getKeyMeta(key);

  const { data, error } = await supabaseAdmin
    .from('cms_content')
    .upsert(
      {
        key,
        locale,
        value,
        content_type: meta.content_type,
        max_length:   meta.max_length,
        updated_by:   adminEmail,
      },
      { onConflict: 'key,locale', ignoreDuplicates: false }
    )
    .select(ALL_FIELDS)
    .single();

  if (error) throw error;
  return data;
}

// ─── Bulk upsert ──────────────────────────────────────────────────────────────

/**
 * Upserts multiple rows in a single operation.
 * Fetches content_type + max_length for each unique key so INSERT into a new
 * locale row satisfies the NOT NULL constraint on content_type.
 * updated_by is set to adminEmail for every row in the batch.
 *
 * @param {Array<{ key, locale, value }>} updates
 * @param {string} adminEmail
 * @returns {Promise<number>} count of rows upserted
 */
export async function upsertMany(updates, adminEmail) {
  // Fetch meta for all unique keys in one query
  const uniqueKeys = [...new Set(updates.map((u) => u.key))];

  const { data: metaRows, error: metaErr } = await supabaseAdmin
    .from('cms_content')
    .select('key, content_type, max_length')
    .in('key', uniqueKeys);

  if (metaErr) throw metaErr;

  // Build key → meta map (any locale row will do — fields are locale-independent)
  const metaMap = {};
  for (const row of metaRows) {
    metaMap[row.key] = { content_type: row.content_type, max_length: row.max_length };
  }

  const rows = updates.map(({ key, locale, value }) => ({
    key,
    locale,
    value,
    content_type: metaMap[key]?.content_type,
    max_length:   metaMap[key]?.max_length ?? null,
    updated_by:   adminEmail,
  }));

  const { data, error } = await supabaseAdmin
    .from('cms_content')
    .upsert(rows, { onConflict: 'key,locale', ignoreDuplicates: false })
    .select('key');

  if (error) throw error;
  return data.length;
}
