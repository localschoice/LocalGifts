/**
 * scripts/verify-give-taxonomy.mjs
 *
 * Give (track 01) — TASK 1 verification script.
 *
 * Proves, against the real running server + real Supabase writes (same
 * pattern as scripts/smoke-test-business-capabilities.js):
 *   1. A category + a preference under it can be created.
 *   2. A preference under a wrong/missing category is rejected (the
 *      trg_gift_give_preference_group / category-id-pairing / group-check
 *      triggers do their job).
 *   3. Deactivating a referenced category does not delete it.
 *   4. A hard-delete attempt on a referenced taxonomy row is rejected
 *      (ON DELETE RESTRICT from the join tables).
 *   5. GET /api/lg/give/taxonomy returns the seeded 5 categories / 8
 *      Food & drink preferences / 6 occasions with correct label_nl/label_en,
 *      plus a taxonomyVersion.
 *
 * All test rows are tagged "[SMOKE TEST]" in their labels and are deleted
 * at the end of the run (in an order that respects ON DELETE RESTRICT),
 * whether the run passes or fails.
 *
 * Usage: node scripts/verify-give-taxonomy.mjs
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) {
    pass += 1;
    console.log(`  ✅ ${label}`);
  } else {
    fail += 1;
    console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

// Test rows created directly via SQL/Supabase, cleaned up at the end.
const created = {
  categoryId: null,
  otherCategoryId: null,
  preferenceId: null,
  giftId: null,
};

async function main() {
  console.log(`\n=== Give Taxonomy verification (RUN_ID=${RUN_ID}) ===\n`);

  // ── 1. Create a category + a preference under it ──────────────────────
  console.log('1. Create category + preference under it');
  {
    const { data: category, error: catErr } = await supabaseAdmin
      .from('give_taxonomy_items')
      .insert({
        system_key: `smoketest_category_${RUN_ID}`,
        group: 'category',
        label_nl: `[SMOKE TEST] Categorie ${RUN_ID}`,
        label_en: `[SMOKE TEST] Category ${RUN_ID}`,
      })
      .select()
      .single();
    check('category insert succeeds', !catErr && !!category, catErr?.message);
    created.categoryId = category?.id ?? null;

    const { data: pref, error: prefErr } = await supabaseAdmin
      .from('give_taxonomy_items')
      .insert({
        system_key: `smoketest_preference_${RUN_ID}`,
        group: 'preference',
        category_id: created.categoryId,
        label_nl: `[SMOKE TEST] Voorkeur ${RUN_ID}`,
        label_en: `[SMOKE TEST] Preference ${RUN_ID}`,
      })
      .select()
      .single();
    check('preference insert under a real category succeeds', !prefErr && !!pref, prefErr?.message);
    created.preferenceId = pref?.id ?? null;
  }

  // ── 2. Reject a preference under a wrong/missing category ─────────────
  console.log('\n2. Reject preference with a missing/invalid category');
  {
    const { error: noCatErr } = await supabaseAdmin.from('give_taxonomy_items').insert({
      system_key: `smoketest_pref_no_category_${RUN_ID}`,
      group: 'preference',
      category_id: null,
      label_nl: '[SMOKE TEST] should fail',
      label_en: '[SMOKE TEST] should fail',
    });
    check(
      'preference with category_id = null is rejected (pairing CHECK)',
      !!noCatErr,
      noCatErr ? undefined : 'insert unexpectedly succeeded',
    );

    // A "wrong" category: point category_id at an OCCASION row instead of
    // a category row — must be rejected by the group-check trigger.
    const { data: occasionRow } = await supabaseAdmin
      .from('give_taxonomy_items')
      .select('id')
      .eq('system_key', 'birthday')
      .single();

    const { error: wrongGroupErr } = await supabaseAdmin.from('give_taxonomy_items').insert({
      system_key: `smoketest_pref_wrong_category_${RUN_ID}`,
      group: 'preference',
      category_id: occasionRow?.id,
      label_nl: '[SMOKE TEST] should fail',
      label_en: '[SMOKE TEST] should fail',
    });
    check(
      "preference pointed at an occasion-group row (not a category) is rejected",
      !!wrongGroupErr,
      wrongGroupErr ? undefined : 'insert unexpectedly succeeded',
    );
  }

  // ── 3. Deactivating a referenced category doesn't delete it ───────────
  console.log('\n3. Deactivate a referenced category — row survives');
  {
    // Reference the category from a real gift so it's "referenced".
    const { data: someGift } = await supabaseAdmin
      .from('gifts')
      .select('id')
      .limit(1)
      .single();
    created.giftId = someGift?.id ?? null;

    if (created.giftId && created.categoryId) {
      const { error: linkErr } = await supabaseAdmin
        .from('gift_give_category')
        .insert({ gift_id: created.giftId, category_id: created.categoryId });
      check('gift → category mapping insert succeeds', !linkErr, linkErr?.message);
    } else {
      check('gift → category mapping insert succeeds', false, 'no existing gift row found to reference');
    }

    const { error: deactivateErr } = await supabaseAdmin
      .from('give_taxonomy_items')
      .update({ active: false })
      .eq('id', created.categoryId);
    check('deactivating the referenced category succeeds (no error)', !deactivateErr, deactivateErr?.message);

    const { data: stillThere } = await supabaseAdmin
      .from('give_taxonomy_items')
      .select('id, active')
      .eq('id', created.categoryId)
      .single();
    check('category row still exists after deactivation', !!stillThere && stillThere.active === false);
  }

  // ── 4. Hard-delete a referenced row is rejected ────────────────────────
  console.log('\n4. Hard-delete a referenced taxonomy row is rejected');
  {
    const { error: deleteErr } = await supabaseAdmin
      .from('give_taxonomy_items')
      .delete()
      .eq('id', created.categoryId);
    check(
      'DELETE on a category referenced by gift_give_category is rejected (ON DELETE RESTRICT)',
      !!deleteErr,
      deleteErr ? undefined : 'delete unexpectedly succeeded',
    );
  }

  // ── 5. Public endpoint returns seeded taxonomy correctly ──────────────
  console.log('\n5. GET /api/lg/give/taxonomy');
  {
    const res = await fetch(`${APP_URL}/api/lg/give/taxonomy`);
    check('endpoint responds 200', res.status === 200, `got ${res.status}`);
    const body = await res.json();

    check('taxonomyVersion is present and numeric', typeof body.taxonomyVersion === 'number' && body.taxonomyVersion > 0);

    // Pre-launch QA point 36 fix — these 5 assertions used to check the
    // OLD give_taxonomy_items-native seed (migration 137's 'food_drink'
    // category etc.). That's stale: commit be7388c ("feat: categories
    // update") intentionally repointed categories/preferences at
    // main_categories/category_labels (shared with Discover, real
    // client-supplied images) — give_taxonomy_items is now only a
    // one-way-synced mirror for FK purposes, not what this endpoint reads
    // for categories/preferences. Occasions are unaffected (still native
    // to give_taxonomy_items) — see the occasion assertions below, unchanged.
    const seededCategoryKeys = ['shops', 'eat-drink', 'experiences', 'services-care'];
    const returnedCategoryKeys = (body.categories ?? []).map((c) => c.system_key);
    check(
      'all 4 real main_categories are present',
      seededCategoryKeys.every((k) => returnedCategoryKeys.includes(k)),
      `got: ${returnedCategoryKeys.join(', ')}`,
    );

    const eatDrink = (body.categories ?? []).find((c) => c.system_key === 'eat-drink');
    // Real NL/EN labels sourced from main_categories.name/name_nl — the
    // fix this checkpoint made (was hardcoded to the English name for
    // both, ignoring name_nl entirely).
    check('eat-drink category has distinct, correct NL/EN labels', eatDrink?.label_nl === 'Eten & Drinken' && eatDrink?.label_en === 'Eat & Drink', JSON.stringify(eatDrink && { en: eatDrink.label_en, nl: eatDrink.label_nl }));
    check('eat-drink has real preferences (from category_labels, not empty)', (eatDrink?.preferences ?? []).length > 0, `got ${eatDrink?.preferences?.length}`);

    const eatDrinkPrefWithNl = (eatDrink?.preferences ?? []).find((p) => p.label_nl && p.label_nl !== p.label_en);
    check('at least one Eat & Drink preference has a real, distinct NL label', !!eatDrinkPrefWithNl, JSON.stringify((eatDrink?.preferences ?? []).map((p) => ({ en: p.label_en, nl: p.label_nl }))));

    check('every returned category has at least one preference (real client content, not the old documented gap)', (body.categories ?? []).every((c) => (c.preferences ?? []).length > 0));

    check('exactly 6 occasions returned', (body.occasions ?? []).length === 6, `got ${body.occasions?.length}`);
    const expectedOccasionKeys = ['birthday', 'thank_you', 'congratulations', 'get_well', 'just_because', 'other_occasion'];
    const returnedOccasionKeys = (body.occasions ?? []).map((o) => o.system_key);
    check(
      'all 6 occasion keys present',
      expectedOccasionKeys.every((k) => returnedOccasionKeys.includes(k)),
      `got: ${returnedOccasionKeys.join(', ')}`,
    );
    const birthday = (body.occasions ?? []).find((o) => o.system_key === 'birthday');
    check('birthday occasion has correct labels', birthday?.label_nl === 'Verjaardag' && birthday?.label_en === 'Birthday');

    // Our own smoke-test category was deactivated in step 3 — must NOT
    // appear in the public endpoint's active-only result.
    const leaked = returnedCategoryKeys.includes(`smoketest_category_${RUN_ID}`);
    check('deactivated smoke-test category does not appear in public endpoint', !leaked);
  }

  // ── Cleanup ─────────────────────────────────────────────────────────────
  console.log('\nCleaning up test data...');
  if (created.giftId && created.categoryId) {
    await supabaseAdmin
      .from('gift_give_category')
      .delete()
      .eq('gift_id', created.giftId)
      .eq('category_id', created.categoryId);
  }
  if (created.preferenceId) {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', created.preferenceId);
  }
  if (created.categoryId) {
    await supabaseAdmin.from('give_taxonomy_items').delete().eq('id', created.categoryId);
  }
  // Any stray rows from the "wrong category" negative-test attempts (which
  // should have failed to insert, but clean up defensively in case a future
  // change silently loosens a constraint).
  await supabaseAdmin
    .from('give_taxonomy_items')
    .delete()
    .like('system_key', `smoketest_%_${RUN_ID}`);
  console.log('Cleanup done.');

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Verification script crashed:', err);
  process.exit(1);
});
