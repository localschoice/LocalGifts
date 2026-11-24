/**
 * scripts/seed-category-labels.js
 *
 * Seeds default category labels into the category_labels table.
 * Re-running is safe — uses ON CONFLICT DO NOTHING so any admin
 * edits made after the first run are never overwritten.
 *
 * Usage:
 *   node scripts/seed-category-labels.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Label definitions ────────────────────────────────────────────────────────

const labels = [
  // ── Food & Drinks ─────────────────────────────────────────────────────────
  { name: 'Restaurant',       category_group: 'food' },
  { name: 'Bar & Café',       category_group: 'food' },
  { name: 'Coffee',           category_group: 'food' },
  { name: 'Lunch',            category_group: 'food' },
  { name: 'Brunch',           category_group: 'food' },
  { name: 'Dinner',           category_group: 'food' },
  { name: 'Breakfast',        category_group: 'food' },
  { name: 'Terrace',          category_group: 'food' },
  { name: 'Cocktail Bar',     category_group: 'food' },
  { name: 'Wine Bar',         category_group: 'food' },
  { name: 'Craft Beer',       category_group: 'food' },
  { name: 'Bakery',           category_group: 'food' },
  { name: 'Takeaway',         category_group: 'food' },
  { name: 'Vegan & Vegetarian', category_group: 'food' },
  { name: 'Fine Dining',      category_group: 'food' },

  // ── Experiences ───────────────────────────────────────────────────────────
  { name: 'Wellness & Spa',   category_group: 'experiences' },
  { name: 'Fitness & Gym',    category_group: 'experiences' },
  { name: 'Yoga',             category_group: 'experiences' },
  { name: 'Nightlife',        category_group: 'experiences' },
  { name: 'Art & Culture',    category_group: 'experiences' },
  { name: 'Entertainment',    category_group: 'experiences' },
  { name: 'Music & Live Events', category_group: 'experiences' },
  { name: 'Outdoor & Nature', category_group: 'experiences' },
  { name: 'Tours & Activities', category_group: 'experiences' },
  { name: 'Sports',           category_group: 'experiences' },

  // ── Services ──────────────────────────────────────────────────────────────
  { name: 'Hair & Beauty',    category_group: 'services' },
  { name: 'Barbershop',       category_group: 'services' },
  { name: 'Nail Studio',      category_group: 'services' },
  { name: 'Massage',          category_group: 'services' },
  { name: 'Retail & Shopping', category_group: 'services' },
  { name: 'Fashion',          category_group: 'services' },
  { name: 'Health & Pharmacy', category_group: 'services' },
  { name: 'Photography',      category_group: 'services' },
  { name: 'Coworking',        category_group: 'services' },
];

// ─── Seed ─────────────────────────────────────────────────────────────────────

async function seed() {
  console.log('');
  console.log('🌱  Seeding category labels...');

  const { error } = await db
    .from('category_labels')
    .upsert(labels, { onConflict: 'name,category_group', ignoreDuplicates: true });

  if (error) {
    console.error('❌  Seed failed:', error.message);
    process.exit(1);
  }

  const grouped = labels.reduce((acc, l) => {
    acc[l.category_group] = (acc[l.category_group] ?? 0) + 1;
    return acc;
  }, {});

  console.log('');
  console.log(`✅  Category labels seeded: ${labels.length} total`);
  console.log(`    food: ${grouped.food}  |  experiences: ${grouped.experiences}  |  services: ${grouped.services}`);
  console.log('');
  console.log('    Re-running this script is safe — existing labels are left unchanged.');
  console.log('');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
