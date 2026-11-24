import supabaseAdmin from '../config/supabaseAdmin.js';

const slugify = (str) =>
  str
    .toString()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

export const getAll = async () => {
  const { data, error } = await supabaseAdmin
    .from('main_categories')
    .select('*')
    .order('sort_order')
    .order('name');

  if (error) throw error;
  return data ?? [];
};

const nextSortOrder = async () => {
  const { data, error } = await supabaseAdmin
    .from('main_categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data?.sort_order ?? 0) + 1;
};

export const create = async ({ name, name_nl, image_url, description_en, description_nl }) => {
  const sort_order = await nextSortOrder();

  // `name_nl` defaults to `name` when not given — same "never blank" rule
  // migration 150's own backfill applies to existing rows.
  const insertData = { name, name_nl: name_nl?.trim() || name, slug: slugify(name), sort_order };
  if (image_url !== undefined) {
    insertData.image_url = image_url || null;
  }
  if (description_en !== undefined) insertData.description_en = description_en?.trim() || null;
  if (description_nl !== undefined) insertData.description_nl = description_nl?.trim() || null;

  const { data, error } = await supabaseAdmin
    .from('main_categories')
    .insert(insertData)
    .select()
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items
  try {
    await supabaseAdmin.from('give_taxonomy_items').upsert({
      id: data.id,
      system_key: data.slug,
      group: 'category',
      label_en: data.name,
      label_nl: data.name_nl || data.name,
      active: data.is_active,
      display_order: data.sort_order,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
  } catch (syncErr) {
    console.warn('[main-categories] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

export const reorder = async (ids) => {
  const results = await Promise.all(
    ids.map((id, index) =>
      supabaseAdmin
        .from('main_categories')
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

export const update = async (id, { name, name_nl, default_activity_window_days, image_url, description_en, description_nl }) => {
  // Direct user report: renaming a main category ("Services & Care" ->
  // "Services") made it silently vanish from the LocalGifts customer app.
  // Root cause — `slug` was being regenerated from the NEW name on every
  // rename, but `slug` isn't just cosmetic: it's the stable key two other
  // real systems match against — local-gifts' own hardcoded
  // MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY map (categoryTaxonomy.js, keyed by
  // slug, decides which legacy gifts.category enum value this main
  // category's Gifts filter by) and, via the give_taxonomy_items sync
  // below, Give's own category matching (lg.give.results.service.js
  // resolves fixed system_keys like 'food_drink' — see that file's own
  // comment on why those must stay stable). Changing the slug orphaned
  // both the moment the name changed, with no error anywhere — the
  // category just silently stopped resolving. `slug` is now set once at
  // creation and never touched by a rename; only `name`/`name_nl` (the
  // actual editable display text) change here.
  const updateData = { name, name_nl: name_nl?.trim() || name };
  // Activity Window config for the Member x Location engagement engine
  // (Module D) — admin-only, per-category default (locations can override
  // per-location). Optional so existing name-only PUT payloads still work.
  if (default_activity_window_days !== undefined) {
    updateData.default_activity_window_days = default_activity_window_days;
  }
  if (image_url !== undefined) {
    updateData.image_url = image_url || null;
  }
  if (description_en !== undefined) updateData.description_en = description_en?.trim() || null;
  if (description_nl !== undefined) updateData.description_nl = description_nl?.trim() || null;

  const { data, error } = await supabaseAdmin
    .from('main_categories')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items — `system_key` deliberately NOT included
  // here (see this function's own comment above): it must stay whatever it
  // was set to at creation, never re-derived from the new name.
  try {
    await supabaseAdmin.from('give_taxonomy_items').update({
      label_en: data.name,
      label_nl: data.name_nl || data.name,
      active: data.is_active,
      display_order: data.sort_order,
      updated_at: new Date().toISOString(),
    }).eq('id', id);
  } catch (syncErr) {
    console.warn('[main-categories] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

export const toggle = async (id) => {
  const { data: current, error: fetchError } = await supabaseAdmin
    .from('main_categories')
    .select('is_active')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('main_categories')
    .update({ is_active: !current.is_active })
    .eq('id', id)
    .select('id, is_active')
    .single();

  if (error) throw error;

  // Sync with give_taxonomy_items — real bug, found by actually testing
  // this endpoint (not caught by inspection alone): the Supabase query
  // builder is thenable but has no real `.catch` method, so calling it
  // here threw synchronously (`... .catch is not a function`) on every
  // single toggle, well after `main_categories` had already committed
  // the real update. That thrown error propagated out of this function
  // and turned every toggle into a 500 response — the DB was correct the
  // whole time (a page refresh always showed the real value), but the
  // frontend's mutation always saw a failure and never got to apply its
  // onSuccess update, which is what actually looked like "the toggle
  // needs a refresh to take effect." Same try/await/catch shape `update()`
  // above already uses correctly.
  try {
    await supabaseAdmin
      .from('give_taxonomy_items')
      .update({ active: data.is_active, updated_at: new Date().toISOString() })
      .eq('id', id);
  } catch (syncErr) {
    console.warn('[main-categories] give_taxonomy_items sync failed:', syncErr.message);
  }

  return data;
};

// Pre-launch QA fix (point 37) — same real gap as category-labels.service.js:
// `locations.main_category_id`/`offers.main_category_id` are both
// `ON DELETE SET NULL` (migrations 062, 082) — a hard delete silently
// orphaned real businesses/offers with no warning. `category_labels.
// main_category_id` is already `ON DELETE RESTRICT` at the DB level (caught
// as 23503 by the controller), but checked here too so ALL three reference
// sources get the same clear, blocked response instead of two different
// failure shapes for what's the same real problem.
async function referenceCount(id) {
  const [labels, locations, offers] = await Promise.all([
    supabaseAdmin.from('category_labels').select('*', { count: 'exact', head: true }).eq('main_category_id', id),
    supabaseAdmin.from('locations').select('*', { count: 'exact', head: true }).eq('main_category_id', id),
    supabaseAdmin.from('offers').select('*', { count: 'exact', head: true }).eq('main_category_id', id),
  ]);
  if (labels.error) throw labels.error;
  if (locations.error) throw locations.error;
  if (offers.error) throw offers.error;
  return (labels.count ?? 0) + (locations.count ?? 0) + (offers.count ?? 0);
}

export const remove = async (id) => {
  const count = await referenceCount(id);
  if (count > 0) {
    return { blocked: true, referenceCount: count };
  }

  const { error } = await supabaseAdmin
    .from('main_categories')
    .delete()
    .eq('id', id);

  if (error) throw error;

  // Sync with give_taxonomy_items — same real bug as toggle() above (a
  // bare Supabase query builder has no `.catch`), fixed the same way.
  try {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', id);
  } catch (syncErr) {
    console.warn('[main-categories] give_taxonomy_items sync failed:', syncErr.message);
  }

  return { blocked: false };
};
