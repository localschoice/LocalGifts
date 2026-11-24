/**
 * scripts/assign-gift-subcategories.js
 *
 * One-off test-data helper: assigns every existing `gifts` row a real
 * `category_label_id` — a random ACTIVE subcategory under that gift's own
 * (legacy) main `category` — so Discover's new subcategory filter
 * (localhost:3000/discover) has real data to filter against instead of
 * every gift showing up with no subcategory at all.
 *
 * `gifts.category` itself is left untouched — only `category_label_id` is
 * set. Safe to re-run (always overwrites, doesn't skip already-set rows).
 *
 * Usage:
 *   node scripts/assign-gift-subcategories.js
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

// Same mapping as constants/localgifts.js's MAIN_CATEGORY_SLUG_TO_GIFT_CATEGORY,
// inverted — legacy gifts.category value -> main_categories.slug.
const GIFT_CATEGORY_TO_MAIN_SLUG = {
  shops: 'shops',
  groceries: 'shops',
  eat_drink: 'eat-drink',
  experiences: 'experiences',
  services_care: 'services-care',
  services: 'services-care',
};

async function run() {
  const { data: mainCategories, error: mcErr } = await supabaseAdmin
    .from('main_categories')
    .select('id, slug');
  if (mcErr) throw mcErr;
  const mainCategoryIdBySlug = Object.fromEntries(mainCategories.map((c) => [c.slug, c.id]));

  const { data: labels, error: labelErr } = await supabaseAdmin
    .from('category_labels')
    .select('id, name, main_category_id')
    .eq('is_active', true);
  if (labelErr) throw labelErr;

  const labelsByMainCategoryId = new Map();
  for (const label of labels) {
    if (!labelsByMainCategoryId.has(label.main_category_id)) labelsByMainCategoryId.set(label.main_category_id, []);
    labelsByMainCategoryId.get(label.main_category_id).push(label);
  }

  const { data: gifts, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .select('id, title_en, category');
  if (giftErr) throw giftErr;

  const skipped = [];
  let updated = 0;

  for (const gift of gifts) {
    const mainSlug = GIFT_CATEGORY_TO_MAIN_SLUG[gift.category];
    const mainCategoryId = mainSlug && mainCategoryIdBySlug[mainSlug];
    const candidates = mainCategoryId ? labelsByMainCategoryId.get(mainCategoryId) : null;

    if (!candidates?.length) {
      skipped.push(gift);
      continue;
    }

    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const { error } = await supabaseAdmin
      .from('gifts')
      .update({ category_label_id: chosen.id })
      .eq('id', gift.id);
    if (error) throw error;

    console.log(`  ${gift.title_en} (${gift.category}) -> ${chosen.name}`);
    updated += 1;
  }

  console.log('');
  console.log(`Updated ${updated} gift(s).`);
  if (skipped.length) {
    console.log(`Skipped ${skipped.length} gift(s) — no resolvable main category / subcategories:`);
    for (const g of skipped) console.log(`  ${g.title_en} — category: ${JSON.stringify(g.category)}`);
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
