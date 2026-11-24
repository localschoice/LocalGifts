/**
 * scripts/seed-give3-taxonomy.js
 *
 * Publishes the approved Give 2.0 + GMC R2 taxonomy (constants/give3Taxonomy.js) into the give3_* tables (migration 190).
 * Idempotent: rows are matched by their stable key / code, so re-running never duplicates anything, and it only INSERTS missing
 * rows and fills missing links. It never overwrites a label, order or active flag that Admin has since changed, and never deletes.
 * Pass --force-labels to reset labels/order of the seeded rows back to the document values.
 *
 * Usage (from BACKEND/):  node scripts/seed-give3-taxonomy.js [--force-labels]
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  GIVE3_WISH_CATEGORIES, GIVE3_WISHES, GIVE3_GOALS, GIVE3_SUBGOALS, GIVE3_RELATIONSHIPS, GIVE3_OCCASIONS, GIVE3_PARTICIPANT_OPTIONS,
  GIVE3_REFINEMENT_GROUPS, GIVE3_CUISINES, GIVE3_CUISINE_PARENT, wishCategoryCode, validateGive3Taxonomy,
} from '../constants/give3Taxonomy.js';

const FORCE = process.argv.includes('--force-labels');
const problems = validateGive3Taxonomy();
if (problems.length) { console.error('Seed data is invalid:\n- ' + problems.join('\n- ')); process.exit(1); }

const must = (res, what) => { if (res.error) throw new Error(`${what}: ${res.error.message}`); return res.data; };

/** Insert rows whose `matchCol` value is missing; (with --force-labels) also reset labels/order of existing ones. */
async function upsertByKey(table, matchCol, rows) {
  const existing = must(await supabaseAdmin.from(table).select(`id, ${matchCol}`), `read ${table}`);
  const have = new Map(existing.map((r) => [r[matchCol], r.id]));
  const toInsert = rows.filter((r) => !have.has(r[matchCol]));
  if (toInsert.length) must(await supabaseAdmin.from(table).insert(toInsert).select('id'), `insert ${table}`);
  if (FORCE) {
    for (const r of rows.filter((x) => have.has(x[matchCol]))) {
      const { [matchCol]: _k, ...rest } = r;
      must(await supabaseAdmin.from(table).update(rest).eq('id', have.get(r[matchCol])).select('id'), `update ${table}`);
    }
  }
  const all = must(await supabaseAdmin.from(table).select(`id, ${matchCol}`), `re-read ${table}`);
  console.log(`  ${table}: ${toInsert.length} inserted, ${rows.length - toInsert.length} already present`);
  return new Map(all.map((r) => [r[matchCol], r.id]));
}

console.log('Seeding the Give 2.0 + GMC R2 taxonomy ...');

const catId = await upsertByKey('give3_wish_categories', 'code', GIVE3_WISH_CATEGORIES.map((c, i) => ({ code: c.code, label_nl: c.nl, label_en: c.en, display_order: i + 1 })));
const goalId = await upsertByKey('give3_goals', 'key', GIVE3_GOALS.map(([key, nl, en], i) => ({ key, label_nl: nl, label_en: en, display_order: i + 1 })));
const wishId = await upsertByKey('give3_wishes', 'code', GIVE3_WISHES.map(([code, nl, en], i) => ({ code, category_id: catId.get(wishCategoryCode(code)), label_nl: nl, label_en: en, display_order: i + 1 })));
const subId = await upsertByKey('give3_subgoals', 'key', GIVE3_SUBGOALS.map((s, i) => ({ key: s.key, goal_id: goalId.get(s.goal), label_nl: s.nl, label_en: s.en, display_order: i + 1 })));

// Wish links: (subgoal, wish) is unique, so only missing pairs are inserted.
const existingLinks = must(await supabaseAdmin.from('give3_subgoal_wishes').select('subgoal_id, wish_id'), 'read links');
const haveLink = new Set(existingLinks.map((l) => `${l.subgoal_id}:${l.wish_id}`));
const links = [];
for (const s of GIVE3_SUBGOALS) {
  const primary = [...s.top3, ...s.others];
  primary.forEach((code, i) => links.push({ subgoal_id: subId.get(s.key), wish_id: wishId.get(code), kind: 'primary', is_default_top: i < 3, position: i + 1 }));
  s.additional.forEach((code, i) => links.push({ subgoal_id: subId.get(s.key), wish_id: wishId.get(code), kind: 'additional', is_default_top: false, position: i + 1 }));
}
const newLinks = links.filter((l) => !haveLink.has(`${l.subgoal_id}:${l.wish_id}`));
if (newLinks.length) must(await supabaseAdmin.from('give3_subgoal_wishes').insert(newLinks).select('id'), 'insert links');
console.log(`  give3_subgoal_wishes: ${newLinks.length} inserted, ${links.length - newLinks.length} already present (expected total ${links.length})`);

// Options (one table; refinement values/cuisines point at their parent).
async function seedOptions(kind, items, parentOf) {
  const existing = must(await supabaseAdmin.from('give3_options').select('id, key').eq('kind', kind), `read ${kind}`);
  const have = new Map(existing.map((r) => [r.key, r.id]));
  const rows = items.map(([key, nl, en], i) => ({ kind, key, label_nl: nl, label_en: en, display_order: i + 1, parent_id: parentOf ? parentOf(key) : null }));
  const toInsert = rows.filter((r) => !have.has(r.key));
  if (toInsert.length) must(await supabaseAdmin.from('give3_options').insert(toInsert).select('id'), `insert ${kind}`);
  const all = must(await supabaseAdmin.from('give3_options').select('id, key').eq('kind', kind), `re-read ${kind}`);
  console.log(`  give3_options[${kind}]: ${toInsert.length} inserted, ${rows.length - toInsert.length} already present`);
  return new Map(all.map((r) => [r.key, r.id]));
}
await seedOptions('relationship', GIVE3_RELATIONSHIPS);
await seedOptions('occasion', GIVE3_OCCASIONS);
await seedOptions('participant', GIVE3_PARTICIPANT_OPTIONS);
const groupId = await seedOptions('refine_group', GIVE3_REFINEMENT_GROUPS.map((g) => [g.key, g.nl, g.en]));
const valueIdByGroup = {};
for (const g of GIVE3_REFINEMENT_GROUPS) {
  const ids = await seedOptions('refine_value', g.values, () => groupId.get(g.key));
  valueIdByGroup[g.key] = ids;
}
const lekkerEten = valueIdByGroup[GIVE3_CUISINE_PARENT.group].get(GIVE3_CUISINE_PARENT.value);
await seedOptions('cuisine', GIVE3_CUISINES, () => lekkerEten);

console.log('Done. Verify with: node --test __tests__/give3.taxonomy.test.js');
process.exit(0);
