import supabaseAdmin from '../config/supabaseAdmin.js';

// "New" window for the has_new flag on category tiles — a benefit created
// within the last N days anywhere in that category counts as new. Display
// framing of the freshness window is a frontend concern; this is just the
// cheapest server-side definition to compute against `deals.created_at`.
const NEW_BENEFIT_WINDOW_DAYS = 7;

// Direct user bug fix (2026-09-15, live production report — "categories
// didn't correctly load" on the LocalGifts business sign-up page): this
// endpoint used to run its 3 independent queries (main_categories,
// category_labels, locations) one after another, fully sequentially, even
// though none of them depend on each other's results — only `deals`
// genuinely needs `locations`' own output (the location ids to filter by).
// Confirmed live: this endpoint was taking 1.7-4.7s per real request against
// production, consistently, not just on a cold start — comfortably long
// enough to exceed the frontend's single retry (QueryProvider.jsx's global
// `retry: 1`) and surface as an outright load failure on a page (sign-up)
// that can't proceed without this data. Running the 3 independent queries
// together cuts this to 2 sequential round trips instead of 4.
// The description columns come from migration 198; until it is applied the list still loads, just without them.
const MAIN_COLUMNS = 'id, name, name_nl, slug, is_active, image_url, sort_order';
async function selectMainCategories() {
  const withDesc = await supabaseAdmin.from('main_categories').select(`${MAIN_COLUMNS}, description_en, description_nl`).order('sort_order').order('name');
  if (withDesc.error?.code === '42703') return supabaseAdmin.from('main_categories').select(MAIN_COLUMNS).order('sort_order').order('name');
  return withDesc;
}

export const getCategories = async () => {
  const [
    { data: mainCategories, error: mainError },
    { data: labels, error: labelError },
    { data: locations, error: locationsError },
  ] = await Promise.all([
    selectMainCategories(),
    supabaseAdmin
      .from('category_labels')
      .select('id, name, name_nl, main_category_id, is_active, image_url, sort_order')
      .order('sort_order')
      .order('name'),
    supabaseAdmin
      .from('locations')
      .select('id, main_category_id')
      .eq('active', true)
      .not('main_category_id', 'is', null),
  ]);

  if (mainError) throw mainError;
  if (labelError) throw labelError;
  if (locationsError) throw locationsError;

  const aggregates = await getCategoryAggregates(mainCategories ?? [], locations ?? []);

  return (mainCategories ?? []).map((category) => ({
    ...category,
    subcategories: (labels ?? []).filter((l) => l.main_category_id === category.id),
    ...(aggregates.get(category.id) ?? { location_count: 0, benefit_count: 0, has_new: false }),
  }));
};

// Per-category place count, benefit count, and "new" indicator — computed
// from `locations` (active, grouped by main_category_id) and `deals` (active,
// joined through their location's main_category_id) so the frontend's Home
// tab tiles don't have to fetch the full locations table just to derive counts.
//
// `locations` is now passed in (fetched by getCategories() itself, in
// parallel with main_categories/category_labels — see that function's own
// comment) rather than queried again here, closing the real sequential-
// round-trip performance bug this fix addresses.
async function getCategoryAggregates(mainCategories, locations) {
  const aggregates = new Map(
    mainCategories.map((c) => [c.id, { location_count: 0, benefit_count: 0, has_new: false }]),
  );
  if (!mainCategories.length) return aggregates;

  for (const loc of locations ?? []) {
    const entry = aggregates.get(loc.main_category_id);
    if (entry) entry.location_count += 1;
  }

  const locationCategoryById = new Map((locations ?? []).map((l) => [l.id, l.main_category_id]));
  const locationIds = (locations ?? []).map((l) => l.id);
  if (!locationIds.length) return aggregates;

  const { data: deals, error: dealsError } = await supabaseAdmin
    .from('deals')
    .select('location_id, created_at')
    .eq('active', true)
    .in('location_id', locationIds);

  if (dealsError) throw dealsError;

  const newSince = Date.now() - NEW_BENEFIT_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  for (const deal of deals ?? []) {
    const categoryId = locationCategoryById.get(deal.location_id);
    const entry = aggregates.get(categoryId);
    if (!entry) continue;
    entry.benefit_count += 1;
    if (new Date(deal.created_at).getTime() >= newSince) entry.has_new = true;
  }

  return aggregates;
}
