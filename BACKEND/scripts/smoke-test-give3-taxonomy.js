/**
 * scripts/smoke-test-give3-taxonomy.js
 *
 * Give 2.0 + GMC R2, Phase 2 - live checks of the new taxonomy in the real database and of GET /api/lg/give/taxonomy3
 * (migration 190 applied and scripts/seed-give3-taxonomy.js run). Compares what the API returns with the document's numbers and with
 * constants/give3Taxonomy.js, checks the data-integrity rules (string codes, no duplicate links, Admin changes apply dynamically and
 * are restored), and that only approved + active Gift-to-Wish associations are usable. Uses a [SMOKE TEST] Gift that is deleted again.
 *
 * Usage (from BACKEND/): node scripts/smoke-test-give3-taxonomy.js
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIVE3_SUBGOALS, GIVE3_WISHES, GIVE3_RELATIONSHIPS, GIVE3_OCCASIONS, GIVE3_REFINEMENT_GROUPS, GIVE3_CUISINES } from '../constants/give3Taxonomy.js';

const APP = `http://localhost:${process.env.PORT || 3001}`;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const get = async () => (await fetch(`${APP}/api/lg/give/taxonomy3`)).json();

const RUN = Date.now().toString(36);
let giftId = null; let locationId = null;
try {
  console.log('\n-- The published taxonomy (API) --');
  let tx = await get();
  const subgoals = tx.goals.flatMap((g) => g.subgoals);
  check('9 goals, 19 subgoals, 30 Wishes, 5 Wish categories', tx.goals.length === 9 && subgoals.length === 19 && tx.wishes.length === 30 && tx.wish_categories.length === 5, `${tx.goals.length}/${subgoals.length}/${tx.wishes.length}/${tx.wish_categories.length}`);
  check('135 primary and 57 additional links', subgoals.reduce((n, s) => n + s.wishes.primary.length, 0) === 135 && subgoals.reduce((n, s) => n + s.wishes.additional.length, 0) === 57);
  check('Wish codes are four-character strings, leading zeros kept (0101)', tx.wishes.every((w) => typeof w.code === 'string' && /^\d{4}$/.test(w.code)) && tx.wishes.some((w) => w.code === '0101'));
  check('every subgoal route keeps the approved order and its default top 3', GIVE3_SUBGOALS.every((s) => {
    const live = subgoals.find((x) => x.key === s.key);
    return JSON.stringify(live.wishes.primary.map((w) => w.code)) === JSON.stringify([...s.top3, ...s.others])
      && JSON.stringify(live.wishes.primary.filter((w) => w.default_top).map((w) => w.code)) === JSON.stringify(s.top3)
      && JSON.stringify(live.wishes.additional.map((w) => w.code)) === JSON.stringify(s.additional);
  }));
  check('17 routes have seven Wishes, 2 have eight; 0405 is reachable via "Ik dacht aan jou"', subgoals.filter((s) => s.wishes.primary.length === 7).length === 17 && subgoals.filter((s) => s.wishes.primary.length === 8).length === 2 && subgoals.find((s) => s.key === 'thought_of_you').wishes.primary.some((w) => w.code === '0405'));
  check('Dutch labels match the document and every item also has an English label', tx.wishes.every((w) => w.label_nl && w.label_en) && GIVE3_WISHES.every(([c, nl]) => tx.wishes.find((w) => w.code === c)?.label_nl === nl));
  check('relationships (10, incl. Vrienden separate from Vriend(in)), occasions (10), participant options (5)', tx.relationships.length === 10 && tx.occasions.length === 10 && tx.participant_options.length === 5 && ['friend', 'friends'].every((k) => tx.relationships.some((r) => r.key === k)) && tx.relationships.length === GIVE3_RELATIONSHIPS.length && tx.occasions.length === GIVE3_OCCASIONS.length);
  check('five more refinement groups; 16 cuisines only under Interesse -> Lekker eten', tx.refinement_groups.length === GIVE3_REFINEMENT_GROUPS.length
    && tx.refinement_groups.flatMap((g) => g.values).filter((v) => v.cuisines).length === 1
    && tx.refinement_groups.find((g) => g.key === 'interest').values.find((v) => v.key === 'good_food').cuisines.length === GIVE3_CUISINES.length);
  check('limit of 5 explicit Wishes and a taxonomyVersion are returned', tx.limits.max_explicit_wishes === 5 && !Number.isNaN(Date.parse(tx.taxonomyVersion)));

  console.log('\n-- Admin changes apply dynamically (and are restored) --');
  const { data: wish } = await supabaseAdmin.from('give3_wishes').select('id, code, active, label_en').eq('code', '0405').single();
  const v0 = tx.taxonomyVersion;
  await supabaseAdmin.from('give3_wishes').update({ active: false }).eq('id', wish.id);
  tx = await get();
  check('deactivating Wish 0405 hides it everywhere (flat list and its subgoal routes)', !tx.wishes.some((w) => w.code === '0405') && !tx.goals.flatMap((g) => g.subgoals).some((s) => s.wishes.primary.some((w) => w.code === '0405')));
  check('taxonomyVersion changes after an edit (stale sessions can be detected)', tx.taxonomyVersion !== v0);
  await supabaseAdmin.from('give3_wishes').update({ active: true }).eq('id', wish.id);
  tx = await get();
  check('re-activating it restores it with its history (same record, same code)', tx.wishes.some((w) => w.code === '0405'));

  console.log('\n-- Data integrity --');
  const dupLink = await supabaseAdmin.from('give3_subgoal_wishes').select('subgoal_id, wish_id');
  check('no duplicate Wish link inside a subgoal', new Set(dupLink.data.map((l) => `${l.subgoal_id}:${l.wish_id}`)).size === dupLink.data.length && dupLink.data.length === 192);
  const badCode = await supabaseAdmin.from('give3_wishes').insert({ code: '12', category_id: wish ? (await supabaseAdmin.from('give3_wish_categories').select('id').limit(1).single()).data.id : null, label_nl: 'x', label_en: 'x' });
  check('a Wish code that is not four characters is rejected', !!badCode.error);
  const dupCode = await supabaseAdmin.from('give3_wishes').insert({ code: '0101', category_id: (await supabaseAdmin.from('give3_wish_categories').select('id').limit(1).single()).data.id, label_nl: 'x', label_en: 'x' });
  check('a duplicate Wish code is rejected (one Wish entity, reused across subgoals)', !!dupCode.error);

  console.log('\n-- Gift-to-Wish associations: only approved + active ones count --');
  const { data: loc } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Give3 ${RUN}`, slug: `smoke-test-give3-${RUN}`, category: 'Bar & Café', description_nl: 'Test', description_en: 'Test',
    address: 'Test Street 1', active: false, scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  locationId = loc.id;
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: loc.id, type: 'offer', title_nl: '[SMOKE TEST] Give3', title_en: '[SMOKE TEST] Give3', category: 'eat_drink', price_cents: 5000,
    offer_conditions_nl: 'Test', offer_conditions_en: 'Test', validity_days: 365, status: 'draft',
  }).select().single();
  giftId = gift.id;
  const { data: w0101 } = await supabaseAdmin.from('give3_wishes').select('id').eq('code', '0101').single();
  let ins = await supabaseAdmin.from('give3_gift_wishes').insert({ gift_id: gift.id, wish_id: w0101.id }).select().single();
  check('a new association starts as proposed (never counts until Admin approves)', !ins.error && ins.data.status === 'proposed' && ins.data.approved_at === null, ins.error?.message);
  ins = await supabaseAdmin.from('give3_gift_wishes').insert({ gift_id: gift.id, wish_id: w0101.id });
  check('the same Gift + Wish cannot be stored twice', !!ins.error);
  const badStatus = await supabaseAdmin.from('give3_gift_wishes').update({ status: 'maybe' }).eq('gift_id', gift.id);
  check('only proposed / approved / rejected are valid statuses', !!badStatus.error);
  const usable = async () => (await supabaseAdmin.from('give3_gift_wishes').select('id').eq('gift_id', gift.id).eq('status', 'approved').eq('active', true)).data.length;
  check('before approval no association is usable', (await usable()) === 0);
  await supabaseAdmin.from('give3_gift_wishes').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('gift_id', gift.id);
  check('after approval it is usable', (await usable()) === 1);
} finally {
  if (giftId) await supabaseAdmin.from('gifts').delete().eq('id', giftId); // associations cascade
  if (locationId) await supabaseAdmin.from('locations').delete().eq('id', locationId);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
