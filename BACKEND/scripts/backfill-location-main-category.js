/**
 * scripts/backfill-location-main-category.js
 *
 * One-off data fix: `seed-client-categories.js` (the reseed that built the
 * new Shops / Eat & Drink / Experiences / Services & Care taxonomy)
 * blanket-remapped EVERY location's `main_category_id` to Eat & Drink as a
 * placeholder ("Remap locations to Eat & Drink as default", step 6) — so
 * every location, regardless of its real category, ended up pointing at
 * Eat & Drink. This backfills the real value from each location's legacy
 * free-text `category` column instead.
 *
 * Mapping (built from the actual distinct `category` values found in the
 * table): 'Groceries' maps to Shops (Groceries is one of Shops' own
 * subcategories, not a main category of its own), 'Cafe'/'Bar & Café'/
 * 'Restaurants' map to Eat & Drink, 'Fitness & Health' maps to
 * Services & Care. Rows with a null/unrecognized category are left
 * untouched and reported, not guessed.
 *
 * Safe to re-run — always sets main_category_id from `category`, it
 * doesn't only touch nulls.
 *
 * Usage:
 *   node scripts/backfill-location-main-category.js
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const CATEGORY_TO_SLUG = {
  'Shops': 'shops',
  'Groceries': 'shops',
  'Eat & Drink': 'eat-drink',
  'Cafe': 'eat-drink',
  'Bar & Café': 'eat-drink',
  'Restaurants': 'eat-drink',
  'Experiences': 'experiences',
  'Services': 'services-care',
  'Fitness & Health': 'services-care',
};

async function run() {
  const { data: mainCategories, error: mcErr } = await supabaseAdmin
    .from('main_categories')
    .select('id, slug');
  if (mcErr) throw mcErr;

  const idBySlug = Object.fromEntries(mainCategories.map((c) => [c.slug, c.id]));
  for (const slug of Object.values(CATEGORY_TO_SLUG)) {
    if (!idBySlug[slug]) throw new Error(`main_categories has no row with slug "${slug}" — aborting`);
  }

  const { data: locations, error: locErr } = await supabaseAdmin
    .from('locations')
    .select('id, name, category, main_category_id');
  if (locErr) throw locErr;

  const skipped = [];
  let updated = 0;

  for (const loc of locations) {
    const slug = CATEGORY_TO_SLUG[loc.category];
    if (!slug) {
      skipped.push(loc);
      continue;
    }

    const targetId = idBySlug[slug];
    if (loc.main_category_id === targetId) continue;

    const { error } = await supabaseAdmin
      .from('locations')
      .update({ main_category_id: targetId })
      .eq('id', loc.id);
    if (error) throw error;

    console.log(`  ${loc.name} — "${loc.category}" → ${slug}`);
    updated += 1;
  }

  console.log('');
  console.log(`Updated ${updated} location(s).`);
  if (skipped.length) {
    console.log(`Skipped ${skipped.length} location(s) with no mapping (left as-is):`);
    for (const loc of skipped) {
      console.log(`  ${loc.name} — category: ${JSON.stringify(loc.category)}`);
    }
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
