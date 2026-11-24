/**
 * Simplified gift mapping (27 Oct 2026) - one-time data migration, run AFTER db/migrations/199_simplified_gift_classification.sql.
 *
 * Existing Gifts keep working: this fills each Gift's new Moments and Interests from what the OLD matching used to conclude about it
 * (so nothing that matched before silently drops out), without removing any old data:
 *   Moments   a Gift gets a Moment when it carries one of that Moment's primary / secondary Wishes (give3_moment_wishes)
 *   Interests a Gift gets an Interest (chip) when one of the chip's rules matches its Wishes / wish categories / refinement values / type
 * Interests are only kept when they belong to one of the Gift's categories. Admin can change everything afterwards; Admin-set values are
 * never overwritten (a Gift that already has any Moment or Interest row is skipped).
 *
 *   node scripts/migrate-gift-classification.mjs          dry run (prints what it would write)
 *   node scripts/migrate-gift-classification.mjs --apply  writes
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const apply = process.argv.includes('--apply');
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data ?? []; };

const [gifts, giftWishes, wishes, momentWishes, moments, prefs, rules, giftCats, giftMoments, giftInterests, attrs, attrRefs, options] = await Promise.all([
  supabaseAdmin.from('gifts').select('id, type, status'),
  supabaseAdmin.from('give3_gift_wishes').select('gift_id, wish_id').eq('status', 'approved').eq('active', true),
  supabaseAdmin.from('give3_wishes').select('id, code').eq('active', true),
  supabaseAdmin.from('give3_moment_wishes').select('moment_id, wish_id, kind').eq('active', true),
  supabaseAdmin.from('give3_moments').select('id, key'),
  supabaseAdmin.from('give3_preferences').select('id, key, category_id, is_all'),
  supabaseAdmin.from('give3_preference_rules').select('preference_id, rule_type, rule_value').eq('active', true),
  supabaseAdmin.from('gift_give_category').select('gift_id, category_id'),
  supabaseAdmin.from('gift_give_moments').select('gift_id'),
  supabaseAdmin.from('gift_give_interests').select('gift_id'),
  supabaseAdmin.from('gift_attributes').select('gift_id, attribute_id'),
  supabaseAdmin.from('give3_attribute_refinements').select('attribute_id, refine_value_id'),
  supabaseAdmin.from('give3_options').select('id, key, kind, active'),
]);
const G = must(gifts, 'gifts');
const codeByWish = new Map(must(wishes, 'give3_wishes').map((w) => [w.id, w.code]));
const wishCodesByGift = new Map();
for (const l of must(giftWishes, 'give3_gift_wishes')) {
  const c = codeByWish.get(l.wish_id); if (!c) continue;
  if (!wishCodesByGift.has(l.gift_id)) wishCodesByGift.set(l.gift_id, new Set());
  wishCodesByGift.get(l.gift_id).add(c);
}
const optKeyById = new Map(must(options, 'give3_options').filter((o) => o.kind === 'refine_value' && o.active).map((o) => [o.id, o.key]));
const refByAttr = new Map();
for (const r of must(attrRefs, 'give3_attribute_refinements')) {
  const k = optKeyById.get(r.refine_value_id); if (!k) continue;
  if (!refByAttr.has(r.attribute_id)) refByAttr.set(r.attribute_id, new Set());
  refByAttr.get(r.attribute_id).add(k);
}
const refineByGift = new Map();
for (const a of must(attrs, 'gift_attributes')) {
  if (!refineByGift.has(a.gift_id)) refineByGift.set(a.gift_id, new Set());
  for (const k of refByAttr.get(a.attribute_id) ?? []) refineByGift.get(a.gift_id).add(k);
}
const catsByGift = new Map();
for (const c of must(giftCats, 'gift_give_category')) { if (!catsByGift.has(c.gift_id)) catsByGift.set(c.gift_id, new Set()); catsByGift.get(c.gift_id).add(c.category_id); }
const hasMoment = new Set(must(giftMoments, 'gift_give_moments').map((r) => r.gift_id));
const hasInterest = new Set(must(giftInterests, 'gift_give_interests').map((r) => r.gift_id));

const wishesOfMoment = new Map();
for (const mw of must(momentWishes, 'give3_moment_wishes')) {
  const c = codeByWish.get(mw.wish_id); if (!c) continue;
  if (!wishesOfMoment.has(mw.moment_id)) wishesOfMoment.set(mw.moment_id, new Set());
  wishesOfMoment.get(mw.moment_id).add(c);
}
const rulesByPref = new Map();
for (const r of must(rules, 'give3_preference_rules')) { if (!rulesByPref.has(r.preference_id)) rulesByPref.set(r.preference_id, []); rulesByPref.get(r.preference_id).push(r); }

const momentRows = []; const interestRows = [];
let touched = 0;
for (const g of G) {
  if (hasMoment.has(g.id) || hasInterest.has(g.id)) continue; // already classified by Admin
  const wc = wishCodesByGift.get(g.id) ?? new Set();
  const refine = refineByGift.get(g.id) ?? new Set();
  const gm = []; const gi = [];
  for (const m of must(moments, 'give3_moments')) {
    const set = wishesOfMoment.get(m.id) ?? new Set();
    if ([...wc].some((c) => set.has(c))) gm.push(m.id);
  }
  for (const p of must(prefs, 'give3_preferences')) {
    if (p.is_all || !p.category_id || !(catsByGift.get(g.id)?.has(p.category_id))) continue;
    const hit = (rulesByPref.get(p.id) ?? []).some((r) => (
      (r.rule_type === 'wish' && wc.has(r.rule_value))
      || (r.rule_type === 'wish_category' && [...wc].some((c) => `${c.slice(0, 2)}00` === r.rule_value))
      || (r.rule_type === 'refine_value' && refine.has(r.rule_value))
      || (r.rule_type === 'gift_type' && g.type === r.rule_value)));
    if (hit) gi.push(p.id);
  }
  if (gm.length || gi.length) touched += 1;
  for (const id of gm) momentRows.push({ gift_id: g.id, moment_id: id });
  for (const id of gi) interestRows.push({ gift_id: g.id, interest_id: id });
}
console.log(`${G.length} Gifts; ${touched} get a classification: ${momentRows.length} moment links, ${interestRows.length} interest links${apply ? '' : '  (dry run - add --apply to write)'}`);
if (apply) {
  for (let i = 0; i < momentRows.length; i += 500) must(await supabaseAdmin.from('gift_give_moments').upsert(momentRows.slice(i, i + 500), { onConflict: 'gift_id,moment_id', ignoreDuplicates: true }), 'insert moments');
  for (let i = 0; i < interestRows.length; i += 500) must(await supabaseAdmin.from('gift_give_interests').upsert(interestRows.slice(i, i + 500), { onConflict: 'gift_id,interest_id', ignoreDuplicates: true }), 'insert interests');
  console.log('written.');
}
process.exit(0);
