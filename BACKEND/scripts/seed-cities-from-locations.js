/**
 * scripts/seed-cities-from-locations.js
 *
 * One-off backfill: creates a placeholder "General" Area, turns every distinct
 * existing locations.city text value into a City row under it, and backfills
 * locations.city_id to match. Admin can rename/reorganize areas and reassign
 * cities from the admin UI afterward.
 *
 * Safe to re-run — areas/cities are upserted by slug, and backfill only
 * touches rows where city_id is still NULL.
 *
 * Usage:
 *   node scripts/seed-cities-from-locations.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const DIACRITICS_RE = new RegExp('[\\u0300-\\u036f]', 'g');
const slugify = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

async function seed() {
  console.log('');
  console.log('🌱  Ensuring placeholder "General" area exists...');

  const { error: areaError } = await db
    .from('areas')
    .upsert({ name: 'General', slug: 'general' }, { onConflict: 'slug', ignoreDuplicates: true });

  if (areaError) {
    console.error('❌  Failed to create placeholder area:', areaError.message);
    process.exit(1);
  }

  const { data: area, error: areaFetchError } = await db
    .from('areas')
    .select('id')
    .eq('slug', 'general')
    .single();

  if (areaFetchError) {
    console.error('❌  Failed to fetch placeholder area:', areaFetchError.message);
    process.exit(1);
  }

  console.log('✅  Placeholder area ready.');
  console.log('');
  console.log('🔧  Collecting distinct city values from locations...');

  const { data: locations, error: locError } = await db
    .from('locations')
    .select('id, city, city_id');

  if (locError) {
    console.error('❌  Failed to fetch locations:', locError.message);
    process.exit(1);
  }

  const cityNames = [...new Set(
    (locations ?? [])
      .filter((loc) => !loc.city_id && loc.city)
      .map((loc) => loc.city.trim())
      .filter(Boolean)
  )];

  if (cityNames.length === 0) {
    console.log('    Nothing to backfill — all locations already have a city_id.');
  } else {
    const cityRows = cityNames.map((name) => ({ name, slug: slugify(name), area_id: area.id }));
    const { error: cityError } = await db
      .from('cities')
      .upsert(cityRows, { onConflict: 'name,area_id', ignoreDuplicates: true });

    if (cityError) {
      console.error('❌  Failed to create city rows:', cityError.message);
      process.exit(1);
    }

    console.log(`✅  Created/confirmed ${cityNames.length} city row(s) under "General".`);
    console.log('');
    console.log('🔧  Backfilling locations.city_id...');

    const { data: cities, error: citiesFetchError } = await db
      .from('cities')
      .select('id, name')
      .eq('area_id', area.id);

    if (citiesFetchError) {
      console.error('❌  Failed to fetch city rows:', citiesFetchError.message);
      process.exit(1);
    }

    const cityIdByName = Object.fromEntries(cities.map((c) => [c.name, c.id]));
    let updated = 0;
    let unmatched = 0;

    for (const loc of locations ?? []) {
      if (loc.city_id || !loc.city) continue;
      const cityId = cityIdByName[loc.city.trim()];
      if (!cityId) {
        unmatched++;
        console.warn(`    ⚠️  No city match for location ${loc.id} (city="${loc.city}")`);
        continue;
      }
      const { error: updateError } = await db
        .from('locations')
        .update({ city_id: cityId })
        .eq('id', loc.id);

      if (updateError) {
        console.error(`❌  Failed to backfill location ${loc.id}:`, updateError.message);
        process.exit(1);
      }
      updated++;
    }

    console.log(`✅  Backfilled ${updated} location(s). ${unmatched} unmatched.`);
  }

  console.log('');
  console.log('    Once you\'ve confirmed the backfill looks right, run migration');
  console.log('    066_drop_legacy_city_text.sql to drop the old free-text column.');
  console.log('');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
