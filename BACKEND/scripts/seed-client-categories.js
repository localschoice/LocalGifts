/**
 * BACKEND/scripts/seed-client-categories.js
 *
 * Seeds the client's 4 main categories and their subcategories:
 * 1. Shops (Groceries, Flowers & Plants, Delicatessen, Fashion, Jewelry, Home, Books & Hobby, Gift & Specialty Stores)
 * 2. Eat & Drink (Restaurants, Lunch, Café, Coffee, Bakery, Takeaway, Bars)
 * 3. Experiences (Activities, Workshops, Days Out, Sports & Adventure, Culture, Entertainment)
 * 4. Services & Care (Hair & Beauty, Wellness & Spa, Health & Medical, Fitness & Personal Training, Massage, Barbershop, Pet Care, Professional Services)
 *
 * Uploads the 4 category images from docs/cats/ to Supabase Storage ('location-images' bucket)
 * Resets main_categories, category_labels, and mirrors to give_taxonomy_items.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const DOCS_CATS_DIR = path.resolve(__dirname, '../../docs/cats');

const CATEGORIES_DATA = [
  {
    name: 'Shops',
    slug: 'shops',
    sort_order: 1,
    image_file: 'shop.png',
    subcategories: [
      'Groceries',
      'Flowers & Plants',
      'Delicatessen',
      'Fashion',
      'Jewelry',
      'Home',
      'Books & Hobby',
      'Gift & Specialty Stores',
    ],
  },
  {
    name: 'Eat & Drink',
    slug: 'eat-drink',
    sort_order: 2,
    image_file: 'eat-and-drink.png',
    subcategories: [
      'Restaurants',
      'Lunch',
      'Café',
      'Coffee',
      'Bakery',
      'Takeaway',
      'Bars',
    ],
  },
  {
    name: 'Experiences',
    slug: 'experiences',
    sort_order: 3,
    image_file: 'experience.png',
    subcategories: [
      'Activities',
      'Workshops',
      'Days Out',
      'Sports & Adventure',
      'Culture',
      'Entertainment',
    ],
  },
  {
    name: 'Services & Care',
    slug: 'services-care',
    sort_order: 4,
    image_file: 'service-and-care.png',
    subcategories: [
      'Hair & Beauty',
      'Wellness & Spa',
      'Health & Medical',
      'Fitness & Personal Training',
      'Massage',
      'Barbershop',
      'Pet Care',
      'Professional Services',
    ],
  },
];

const slugify = (str) =>
  str
    .toString()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

async function uploadImage(filename) {
  const filePath = path.join(DOCS_CATS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`[seed] Warning: file not found: ${filePath}`);
    return null;
  }

  const fileBuffer = fs.readFileSync(filePath);
  const storagePath = `categories/${filename}`;

  const { error } = await supabaseAdmin.storage
    .from('location-images')
    .upload(storagePath, fileBuffer, {
      contentType: 'image/png',
      upsert: true,
    });

  if (error) {
    console.error(`[seed] Upload error for ${filename}:`, error.message);
    return null;
  }

  const { data } = supabaseAdmin.storage
    .from('location-images')
    .getPublicUrl(storagePath);

  console.log(`[seed] Uploaded ${filename} -> ${data.publicUrl}`);
  return data.publicUrl;
}

async function run() {
  console.log('=== Starting Category Taxonomy Seed ===\n');

  // 1. Upload Images
  console.log('Step 1: Uploading category images to Supabase Storage...');
  const uploadedUrls = {};
  for (const cat of CATEGORIES_DATA) {
    const url = await uploadImage(cat.image_file);
    uploadedUrls[cat.slug] = url || `/cats/${cat.image_file}`;
  }

  // 2. Clear FK references to avoid constraint errors
  console.log('\nStep 2: Clearing existing category FK references on locations & offers...');
  await supabaseAdmin.from('location_secondary_labels').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('locations').update({ primary_label_id: null, main_category_id: null }).neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('offers').update({ main_category_id: null }).neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('gift_give_preferences').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('gift_give_category').delete().neq('gift_id', '00000000-0000-0000-0000-000000000000');

  // 3. Delete old categories and labels
  console.log('Step 3: Deleting old category_labels and main_categories...');
  await supabaseAdmin.from('category_labels').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('main_categories').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('give_taxonomy_items').delete().in('group', ['category', 'preference']);

  // 4. Insert New Main Categories
  console.log('Step 4: Inserting 4 main categories...');
  const createdMainCategories = {};

  for (const cat of CATEGORIES_DATA) {
    const { data: mainCat, error: mcErr } = await supabaseAdmin
      .from('main_categories')
      .insert({
        name: cat.name,
        slug: cat.slug,
        sort_order: cat.sort_order,
        is_active: true,
        image_url: uploadedUrls[cat.slug],
      })
      .select()
      .single();

    if (mcErr) throw mcErr;
    createdMainCategories[cat.slug] = mainCat;
    console.log(`  Created main category: ${mainCat.name} (id: ${mainCat.id})`);

    // Sync to give_taxonomy_items
    await supabaseAdmin.from('give_taxonomy_items').insert({
      id: mainCat.id,
      system_key: mainCat.slug,
      group: 'category',
      label_en: mainCat.name,
      label_nl: mainCat.name,
      active: true,
      display_order: mainCat.sort_order,
    });

    // 5. Insert Subcategories
    console.log(`  Inserting subcategories for ${mainCat.name}...`);
    for (let i = 0; i < cat.subcategories.length; i++) {
      const subName = cat.subcategories[i];
      const { data: subCat, error: subErr } = await supabaseAdmin
        .from('category_labels')
        .insert({
          name: subName,
          main_category_id: mainCat.id,
          sort_order: i + 1,
          is_active: true,
        })
        .select()
        .single();

      if (subErr) throw subErr;

      // Sync to give_taxonomy_items
      await supabaseAdmin.from('give_taxonomy_items').insert({
        id: subCat.id,
        system_key: slugify(subCat.name) + '-' + subCat.id.slice(0, 6),
        group: 'preference',
        category_id: mainCat.id,
        label_en: subCat.name,
        label_nl: subCat.name,
        active: true,
        display_order: i + 1,
      });
    }
  }

  // 6. Remap locations & gifts to keep existing data functional
  console.log('\nStep 6: Remapping existing locations & gifts to the new taxonomy...');
  const eatDrinkId = createdMainCategories['eat-drink'].id;
  const shopsId = createdMainCategories['shops'].id;
  const expId = createdMainCategories['experiences'].id;

  // Remap locations to Eat & Drink as default
  await supabaseAdmin.from('locations').update({ main_category_id: eatDrinkId }).neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('offers').update({ main_category_id: eatDrinkId }).neq('id', '00000000-0000-0000-0000-000000000000');

  // Remap gifts.category
  await supabaseAdmin.from('gifts').update({ category: 'shops' }).eq('category', 'groceries');
  await supabaseAdmin.from('gifts').update({ category: 'services_care' }).eq('category', 'services');

  // Re-link gifts in gift_give_category
  const { data: gifts } = await supabaseAdmin.from('gifts').select('id, category');
  for (const g of gifts ?? []) {
    let targetCatId = eatDrinkId;
    if (g.category === 'shops') targetCatId = shopsId;
    if (g.category === 'experiences') targetCatId = expId;
    if (g.category === 'services_care') targetCatId = createdMainCategories['services-care'].id;

    await supabaseAdmin.from('gift_give_category').insert({
      gift_id: g.id,
      category_id: targetCatId,
    });
  }

  console.log('\n=== Category Taxonomy Seed Completed Successfully! ===');
}

run().catch((err) => {
  console.error('[seed] Fatal error:', err);
  process.exit(1);
});
