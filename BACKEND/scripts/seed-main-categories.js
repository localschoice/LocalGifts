/**
 * scripts/seed-main-categories.js
 *
 * Seeds the starting main categories and backfills the new
 * category_labels.main_category_id / locations.main_category_id columns
 * from the legacy category_group enum value, before that column is dropped.
 *
 * Safe to re-run — categories are upserted by slug, and backfill only
 * touches rows where main_category_id is still NULL.
 *
 * Usage:
 *   node scripts/seed-main-categories.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Starting main categories — admin can add more from the UI afterward.
// `slug` for food/experiences/services matches the old enum values so the
// backfill below can match legacy rows by slug.
const MAIN_CATEGORIES = [
  { name: 'Food & Drink', slug: 'food' },
  { name: 'Groceries',    slug: 'groceries' },
  { name: 'Experiences',  slug: 'experiences' },
  { name: 'Services',     slug: 'services' },
];

async function seed() {
  console.log('');
  console.log('🌱  Seeding main categories...');

  const { error } = await db
    .from('main_categories')
    .upsert(MAIN_CATEGORIES, { onConflict: 'slug', ignoreDuplicates: true });

  if (error) {
    console.error('❌  Seed failed:', error.message);
    process.exit(1);
  }

  const { data: categories, error: fetchError } = await db
    .from('main_categories')
    .select('id, slug');

  if (fetchError) {
    console.error('❌  Failed to fetch seeded categories:', fetchError.message);
    process.exit(1);
  }

  const idBySlug = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

  console.log('✅  Main categories ready:', categories.map((c) => c.slug).join(', '));
  console.log('');
  console.log('🔧  Backfilling category_labels.main_category_id from category_group...');

  for (const slug of ['food', 'experiences', 'services']) {
    const mainCategoryId = idBySlug[slug];
    if (!mainCategoryId) continue;

    const { error: labelError, count: labelCount } = await db
      .from('category_labels')
      .update({ main_category_id: mainCategoryId }, { count: 'exact' })
      .eq('category_group', slug)
      .is('main_category_id', null);

    if (labelError) {
      console.error(`❌  Failed to backfill category_labels for ${slug}:`, labelError.message);
      process.exit(1);
    }
    console.log(`    category_labels: ${labelCount ?? 0} rows → ${slug}`);

    const { error: locError, count: locCount } = await db
      .from('locations')
      .update({ main_category_id: mainCategoryId }, { count: 'exact' })
      .eq('category_group', slug)
      .is('main_category_id', null);

    if (locError) {
      console.error(`❌  Failed to backfill locations for ${slug}:`, locError.message);
      process.exit(1);
    }
    console.log(`    locations: ${locCount ?? 0} rows → ${slug}`);
  }

  console.log('');
  console.log('✅  Backfill complete. Nothing maps into "groceries" — it did not exist in the');
  console.log('    old enum, so any grocery-type locations need re-tagging from the admin UI.');
  console.log('');
  console.log('    Once you\'ve confirmed the backfill looks right, run migration');
  console.log('    063_drop_legacy_category_group.sql to drop the old enum columns.');
  console.log('');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
