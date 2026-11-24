/**
 * scripts/seed-adaptive-filters-dev-data.js
 *
 * One-off dev-DB backfill: populates the 7 new Adaptive Filters columns
 * (store_type, product_tags, features, experience_type, suitable_for,
 * indoor_outdoor, service_location) on a handful of existing locations so
 * the include-path (a real match, not just "correctly returns zero") is
 * testable end-to-end. See docs/BACKEND_BRIEF_adaptive_filters.md.
 *
 * Picks the best-fit existing location per main_category (groceries /
 * experiences / services) it can find; falls back to any active location
 * of a *different* category if that category currently has none, since
 * these columns aren't category-gated in the DB (same as place_type/
 * meal_times aren't restricted to Eat & Drink today) — clearly logged as a
 * fallback so it's not mistaken for a real Groceries/Services listing.
 * `features` (cross-category) is additionally set on one Eat & Drink
 * location to prove it isn't Groceries-only.
 *
 * Safe to re-run — plain updates by id, idempotent.
 *
 * Usage:
 *   node scripts/seed-adaptive-filters-dev-data.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function seed() {
  const { data: locations, error } = await db
    .from('locations')
    .select('id, name, main_category:main_categories(slug)')
    .eq('active', true);

  if (error) {
    console.error('❌  Failed to fetch locations:', error.message);
    process.exit(1);
  }

  if (!locations?.length) {
    console.error('❌  No active locations found — nothing to seed against.');
    process.exit(1);
  }

  console.log(`🔧  ${locations.length} active location(s) found.`);

  const usedIds = new Set();
  const bySlug = (slug) => locations.find((l) => l.main_category?.slug === slug);
  // Any not-yet-used location, preferring one under a different category
  // than what's already been picked, so the fallback picks don't collide.
  const anyUnused = () => locations.find((l) => !usedIds.has(l.id));

  const updates = [];

  let groceries = bySlug('groceries');
  if (!groceries) {
    groceries = anyUnused();
    console.warn(`⚠️  No location under main_category "groceries" — seeding store_type/product_tags onto "${groceries.name}" (category unchanged) instead, purely to make the filter testable.`);
  }
  usedIds.add(groceries.id);
  updates.push({
    loc: groceries,
    patch: {
      store_type: ['supermarket', 'deli'],
      product_tags: ['organic', 'local_produce', 'bread'],
    },
    note: 'store_type + product_tags',
  });

  let experiences = bySlug('experiences');
  if (!experiences) {
    experiences = anyUnused();
  }
  usedIds.add(experiences.id);
  updates.push({
    loc: experiences,
    patch: {
      experience_type: ['workshop', 'tour'],
      suitable_for: ['adults', 'families'],
      indoor_outdoor: ['outdoor'],
    },
    note: 'experience_type + suitable_for + indoor_outdoor',
  });

  let services = bySlug('services');
  if (!services) {
    services = anyUnused();
    console.warn(`⚠️  No location under main_category "services" — seeding service_location onto "${services.name}" (category unchanged) instead, purely to make the filter testable.`);
  }
  usedIds.add(services.id);
  updates.push({
    loc: services,
    patch: { service_location: ['at_business', 'at_home'] },
    note: 'service_location',
  });

  // Cross-category amenities — deliberately on an Eat & Drink location to
  // prove `features` isn't Groceries-gated.
  const food = bySlug('eat-drink') ?? anyUnused();
  updates.push({
    loc: food,
    patch: { features: ['terrace', 'wheelchair_accessible'] },
    note: 'features (cross-category)',
  });

  for (const { loc, patch, note } of updates) {
    const { error: updateError } = await db.from('locations').update(patch).eq('id', loc.id);
    if (updateError) {
      console.error(`❌  Failed to seed ${loc.name} (${note}):`, updateError.message);
      process.exit(1);
    }
    console.log(`✅  ${loc.name} — ${note}: ${JSON.stringify(patch)}`);
  }

  console.log('');
  console.log('Done. Verify with e.g.:');
  console.log('  GET /api/locations?store_type=supermarket');
  console.log('  GET /api/locations?experience_type=workshop');
  console.log('  GET /api/locations?suitable_for=families');
  console.log('  GET /api/locations?indoor_outdoor=outdoor');
  console.log('  GET /api/locations?service_location=at_home');
  console.log('  GET /api/locations?features=terrace');
  console.log('  GET /api/locations?product_tags=organic');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
