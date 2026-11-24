/**
 * scripts/seed-remaining-give-preferences.mjs
 *
 * One-off content addition, run at the project owner's explicit request
 * (2026-09-09): 4 of the 5 Give categories were seeded with ZERO
 * preferences by track 01's migration 137_give_taxonomy.sql — a real,
 * disclosed gap at the time ("the pack has no source for them" — no
 * supplied mock ever showed these 4 categories' preference sets, only
 * Food & drink's 8 were ever shown in the visual boards).
 *
 * These 16 labels are newly authored now, NOT sourced from the design
 * pack — flagged here explicitly so it's traceable later. The owner can
 * freely edit/reorder/deactivate/delete any of them via the Taxonomy
 * Settings UI (TASK 1) since none of this is locked/mock-sourced content.
 *
 * Goes through the REAL service (adminGive.taxonomy.service.js:create()),
 * not a raw insert — the exact same code path the admin UI itself calls,
 * so system_key generation and give_admin_audit_events logging both
 * happen for real. actor_id = a real existing admin (talha@localstest.com),
 * not a throwaway smoke-test account — this is real, permanent content.
 *
 * Usage: node scripts/seed-remaining-give-preferences.mjs
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { create } from '../services/adminGive.taxonomy.service.js';

const NEW_PREFERENCES = {
  things_to_do: [
    { en: 'Culture & museums', nl: 'Cultuur & musea' },
    { en: 'Live entertainment', nl: 'Live entertainment' },
    { en: 'Outdoor activities', nl: 'Buitenactiviteiten' },
    { en: 'Workshops & classes', nl: 'Workshops & cursussen' },
  ],
  relaxation_care: [
    { en: 'Spa & wellness', nl: 'Spa & wellness' },
    { en: 'Massage', nl: 'Massage' },
    { en: 'Beauty & grooming', nl: 'Beauty & verzorging' },
    { en: 'Fitness & sport', nl: 'Fitness & sport' },
  ],
  shopping: [
    { en: 'Fashion & accessories', nl: 'Mode & accessoires' },
    { en: 'Home & living', nl: 'Wonen' },
    { en: 'Books & media', nl: 'Boeken & media' },
    { en: 'Gifts & specialty', nl: 'Cadeaus & specials' },
  ],
  useful_practical: [
    { en: 'Household services', nl: 'Huishoudelijke diensten' },
    { en: 'Repair & maintenance', nl: 'Reparatie & onderhoud' },
    { en: 'Professional services', nl: 'Professionele diensten' },
    { en: 'Subscriptions & memberships', nl: 'Abonnementen & lidmaatschappen' },
  ],
};

async function main() {
  const { data: admin, error: adminErr } = await supabaseAdmin
    .from('admin_users')
    .select('id, email')
    .eq('email', 'talha@localstest.com')
    .single();
  if (adminErr) throw new Error(`Could not find actor admin: ${adminErr.message}`);

  const { data: categories, error: catErr } = await supabaseAdmin
    .from('give_taxonomy_items')
    .select('id, system_key')
    .eq('group', 'category')
    .in('system_key', Object.keys(NEW_PREFERENCES));
  if (catErr) throw catErr;
  const categoryIdByKey = Object.fromEntries(categories.map((c) => [c.system_key, c.id]));

  for (const [categoryKey, items] of Object.entries(NEW_PREFERENCES)) {
    const categoryId = categoryIdByKey[categoryKey];
    if (!categoryId) { console.error(`❌ Unknown category ${categoryKey} — skipped`); continue; }
    console.log(`\n${categoryKey}:`);
    let order = 1;
    for (const item of items) {
      const row = await create({
        group: 'preference',
        categoryId,
        labelNl: item.nl,
        labelEn: item.en,
        iconKey: null,
        displayOrder: order++,
        actorId: admin.id,
      });
      console.log(`  ✅ ${row.system_key} — ${row.label_en} / ${row.label_nl}`);
    }
  }
  console.log('\nDone.');
}

main().catch((err) => { console.error('FAILED:', err); process.exit(1); });
