import supabaseAdmin from '../config/supabaseAdmin.js';

export const getAll = async ({ main_category_id } = {}) => {
  let query = supabaseAdmin
    .from('category_labels')
    .select('*')
    .order('sort_order')
    .order('name');

  if (main_category_id) {
    query = query.eq('main_category_id', main_category_id);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
};

const nextSortOrder = async () => {
  const { data, error } = await supabaseAdmin
    .from('category_labels')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data?.sort_order ?? 0) + 1;
};

const slugify = (str) =>
  str
    .toString()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

export const create = async ({ name, name_nl, main_category_id, image_url }) => {
  const sort_order = await nextSortOrder();

  // `name_nl` defaults to `name` when not given — same "never blank" rule
  // migration 150's own backfill applies to existing rows.
  const insertData = { name, name_nl: name_nl?.trim() || name, main_category_id, sort_order };
  if (image_url !== undefined) {
    insertData.image_url = image_url || null;
  }

  const { data, error } = await supabaseAdmin
    .from('category_labels')
    .insert(insertData)
    .select()
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items
  try {
    await supabaseAdmin.from('give_taxonomy_items').upsert({
      id: data.id,
      system_key: slugify(data.name) + '-' + data.id.slice(0, 6),
      group: 'preference',
      category_id: data.main_category_id,
      label_en: data.name,
      label_nl: data.name_nl || data.name,
      active: data.is_active,
      display_order: data.sort_order,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
  } catch (syncErr) {
    console.warn('[category-labels] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

export const reorder = async (ids) => {
  const results = await Promise.all(
    ids.map((id, index) =>
      supabaseAdmin
        .from('category_labels')
        .update({ sort_order: index + 1 })
        .eq('id', id)
    )
  );

  const failed = results.find((result) => result.error);
  if (failed) throw failed.error;

  // Sync display_order
  Promise.all(
    ids.map((id, index) =>
      supabaseAdmin
        .from('give_taxonomy_items')
        .update({ display_order: index + 1, updated_at: new Date().toISOString() })
        .eq('id', id)
    )
  ).catch(() => {});
};

export const update = async (id, { name, name_nl, main_category_id, image_url }) => {
  const updateData = { name, name_nl: name_nl?.trim() || name, main_category_id };
  if (image_url !== undefined) {
    updateData.image_url = image_url || null;
  }

  const { data, error } = await supabaseAdmin
    .from('category_labels')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items
  try {
    await supabaseAdmin.from('give_taxonomy_items').update({
      category_id: data.main_category_id,
      label_en: data.name,
      label_nl: data.name_nl || data.name,
      active: data.is_active,
      display_order: data.sort_order,
      updated_at: new Date().toISOString(),
    }).eq('id', id);
  } catch (syncErr) {
    console.warn('[category-labels] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

export const toggle = async (id) => {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('category_labels')
    .select('is_active')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('category_labels')
    .update({ is_active: !current.is_active })
    .eq('id', id)
    .select('id, is_active')
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items — real bug, found by actually testing
  // this endpoint: a bare Supabase query builder chain is thenable but
  // has no real `.catch` method, so calling it here threw synchronously
  // on every toggle, well after `category_labels` had already committed
  // the real update. See admin.main-categories.service.js:toggle's own
  // comment for the full story — same bug, same fix.
  try {
    await supabaseAdmin
      .from('give_taxonomy_items')
      .update({ active: data.is_active, updated_at: new Date().toISOString() })
      .eq('id', id);
  } catch (syncErr) {
    console.warn('[category-labels] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

// Pre-launch QA fix (point 37, "Dynamic + stable taxonomy") — real,
// live-confirmed data-loss bug: this used to hard-delete unconditionally.
// `gifts.category_label_id` and `locations.primary_label_id` are both
// `ON DELETE SET NULL` (migrations 149, 036) — deleting a referenced
// label silently NULLed out a real gift's/location's category with no
// warning, no block, confirmed live before this fix. Mirrors
// adminGive.taxonomy.service.js:remove()'s own already-correct pattern
// (a live reference count blocks the delete instead) rather than
// inventing a second approach.
async function referenceCount(id) {
  const [gifts, locationsPrimary, locationsSecondary] = await Promise.all([
    supabaseAdmin.from('gifts').select('*', { count: 'exact', head: true }).eq('category_label_id', id),
    supabaseAdmin.from('locations').select('*', { count: 'exact', head: true }).eq('primary_label_id', id),
    supabaseAdmin.from('location_secondary_labels').select('*', { count: 'exact', head: true }).eq('label_id', id),
  ]);
  if (gifts.error) throw gifts.error;
  if (locationsPrimary.error) throw locationsPrimary.error;
  if (locationsSecondary.error) throw locationsSecondary.error;
  return (gifts.count ?? 0) + (locationsPrimary.count ?? 0) + (locationsSecondary.count ?? 0);
}

export const remove = async (id) => {
  const count = await referenceCount(id);
  if (count > 0) {
    return { blocked: true, referenceCount: count };
  }

  const { error } = await supabaseAdmin
    .from('category_labels')
    .delete()
    .eq('id', id);

  if (error) throw error;

  // Sync with give_taxonomy_items — same real bug as toggle() above.
  try {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', id);
  } catch (syncErr) {
    console.warn('[category-labels] give_taxonomy_items sync failed:', syncErr.message);
  }

  return { blocked: false };
};
