/**
 * #67 FINAL V5 (client 24 Nov 2026): the ordered rule library -> one record per Gift (badge, exact sentence, chips), only from verified
 * Gift-specific evidence. Covers the V5 decision matrix and every enabled record with positive and negative evidence.
 * Run: node --test --experimental-test-module-mocks __tests__/give3.matchExplain.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { buildMatchResult, selectWhyRecord, WHY_LIBRARY, EVIDENCE } = await import('../services/lg.give3.matchExplain.service.js');

const gift = (o = {}) => ({ gift_id: 'g1', gift_type: o.type ?? 'offer', optionTags: new Set(o.tags ?? []), interestKeys: new Set(o.interests ?? []) });
const query = (prefs = [], s2 = {}) => ({ preferenceKeys: prefs, step2: Object.fromEntries(Object.entries(s2).map(([k, v]) => [k, new Set(v)])) });
const run = (g, q) => buildMatchResult({ gift: g }, q);

test('V5 matrix: Food + together + Italian, all verified -> D01, Perfect, 2 chips', () => {
  const m = run(gift({ tags: ['offer:dinner', 'who:for_two', 'cuisine:italian'] }), query(['food', 'together'], { cuisine: ['italian'] }));
  assert.equal(m.rule_id, 'D01');
  assert.equal(m.badge, 'perfect');
  assert.deepEqual(m.sentence, { nl: 'Heerlijk samen genieten van lekker eten.', en: 'Enjoy great food together.' });
  assert.deepEqual(m.reasons.map((r) => [r.label_nl, r.label_en]), [['Eten & drinken', 'Food & Drinks'], ['Samen genieten', 'Enjoy Together']]);
});

test('V5 matrix: Italian + food, both verified -> K01, default, 1 chip', () => {
  const m = run(gift({ tags: ['offer:dinner', 'cuisine:italian'] }), query(['food'], { cuisine: ['italian'] }));
  assert.deepEqual([m.rule_id, m.badge, m.reasons.length], ['K01', 'found', 1]);
  assert.equal(m.reasons[0].label_en, 'Italian');
});

test('V5 matrix: Food + waterfront -> D04 default 2 chips; Workshop + together without verified capacity -> G01; Dinner for two -> D23', () => {
  assert.deepEqual(((m) => [m.rule_id, m.badge, m.reasons.length])(run(gift({ tags: ['offer:lunch_brunch', 'environment:water'] }), query(['food'], { environment: ['water'] }))), ['D04', 'found', 2]);
  assert.deepEqual(((m) => [m.rule_id, m.badge, m.reasons.length])(run(gift({ tags: ['offer:workshops'] }), query(['together'], { offer: ['workshops'] }))), ['G01', 'found', 1]);
  assert.deepEqual(((m) => [m.rule_id, m.badge, m.reasons.length])(run(gift({ tags: ['offer:dinner', 'who:for_two'] }), query(['together'], { offer: ['dinner'] }))), ['D23', 'found', 2]);
});

test('V5 matrix: Active + experience on the same activity -> S03 (one chip), never a two-reason claim', () => {
  const m = run(gift({ tags: ['offer:outdoor_adventure'], interests: ['experience'] }), query(['sport', 'experience']));
  assert.deepEqual([m.rule_id, m.badge, m.reasons.length], ['S03', 'found', 1]);
});

test('V5 matrix: Dinner selected but only generic food verified -> G02 ineligible, the next eligible record is used', () => {
  const m = run(gift({ tags: ['offer:lunch_brunch'] }), query(['food'], { offer: ['dinner'] }));
  assert.equal(m.rule_id, 'S01');
  assert.equal(run(gift({ tags: ['offer:lunch_brunch'] }), query([], { offer: ['dinner'] })).rule_id, null);
});

test('V5 matrix: no verified selection -> default badge, no explanation, no chips', () => {
  for (const [g, q] of [[gift(), query()], [gift({ tags: ['offer:dinner'] }), query()], [gift(), query(['food', 'together'])]]) {
    assert.deepEqual(((m) => [m.badge, m.rule_id, m.sentence, m.reasons.length])(run(g, q)), ['found', null, null, 0]);
  }
});

test('Perfect only for D01/D02/D11/D22 and only with independent evidence for both', () => {
  for (const r of WHY_LIBRARY) assert.equal(!!r.perfect, ['D01', 'D02', 'D11', 'D22'].includes(r.id), r.id);
  // food verified, together NOT (no confirmed "Voor twee") -> S01, default
  assert.deepEqual(((m) => [m.rule_id, m.badge])(run(gift({ tags: ['offer:dinner'] }), query(['food', 'together']))), ['S01', 'found']);
  // drink-only never proves food
  assert.equal(run(gift({ tags: ['offer:drinks', 'who:for_two'] }), query(['food', 'together'])).rule_id, 'S05');
});

test('the price, a business-wide claim or an interest tag alone never proves "for two"; a Choice never proves a tangible item', () => {
  assert.equal(EVIDENCE.together(gift({ interests: ['together'] })), false);
  assert.equal(EVIDENCE.tangible(gift({ type: 'value', tags: ['offer:jewellery'] })), false);
  assert.equal(EVIDENCE.tangible(gift({ type: 'offer', tags: ['offer:jewellery'] })), true);
  assert.equal(EVIDENCE.dinner_for_two(gift({ type: 'value', tags: ['offer:dinner', 'who:for_two'] })), false);
});

test('D06 stays disabled (exclusive private room is no verified field) and never shows', () => {
  assert.equal(WHY_LIBRARY.find((r) => r.id === 'D06').enabled, false);
  const m = run(gift({ tags: ['offer:massage', 'facility:private_room'] }), query(['relax'], { facility: ['private_room'] }));
  assert.notEqual(m.rule_id, 'D06');
});

// Every enabled record: positive evidence selects it (when nothing earlier in the list also qualifies), missing evidence does not.
const POSITIVE = {
  D01: [['offer:breakfast', 'who:for_two'], [], ['food', 'together'], {}],
  D02: [['offer:spa_wellness', 'who:for_two'], [], ['relax', 'together'], {}],
  D11: [['offer:active_sports', 'who:for_two'], [], ['sport', 'together'], {}],
  D22: [['offer:workshops', 'who:for_two'], [], ['together'], { offer: ['workshops'] }],
  K01: [['cuisine:italian'], [], [], { cuisine: ['italian'] }],
  K02: [['cuisine:japanese'], [], [], { cuisine: ['japanese'] }],
  K05: [['cuisine:indonesian'], [], [], { cuisine: ['indonesian'] }],
  K06: [['cuisine:surinamese'], [], [], { cuisine: ['surinamese'] }],
  K07: [['cuisine:indian'], [], [], { cuisine: ['indian'] }],
  K08: [['cuisine:turkish'], [], [], { cuisine: ['turkish'] }],
  G01: [['offer:workshops'], [], [], { offer: ['workshops'] }],
  D23: [['offer:dinner', 'who:for_two'], [], ['together'], { offer: ['dinner'] }],
  G02: [['offer:dinner'], [], [], { offer: ['dinner'] }],
  G03: [['offer:massage'], [], [], { offer: ['massage'] }],
  D04: [['offer:dinner', 'environment:water'], [], ['food'], { environment: ['water'] }],
  D05: [['offer:dinner', 'facility:terrace'], [], ['food'], { facility: ['terrace'] }],
  D07: [['offer:day_out', 'environment:nature'], [], ['experience'], { environment: ['nature'] }],
  S01: [['offer:high_tea'], [], ['food'], {}],
  S02: [[], ['relax'], ['relax'], {}],
  S03: [[], ['experience'], ['experience'], {}],
  S04: [['offer:flowers_plants'], [], ['physical'], {}],
  S05: [['who:for_two'], [], ['together'], {}],
  S06: [[], ['sport'], ['sport'], {}],
  S07: [[], [], ['value'], {}, 'value'],
};
for (const rec of WHY_LIBRARY.filter((r) => r.enabled !== false)) {
  test(`${rec.id}: positive evidence -> ${rec.id}; each piece of evidence removed -> not ${rec.id}; NL and EN are the same record`, () => {
    const [tags, interests, prefs, s2, type] = POSITIVE[rec.id];
    const q = query(prefs, s2);
    const m = run(gift({ tags, interests, type }), q);
    assert.equal(m.rule_id, rec.id);
    assert.ok(m.sentence.nl && m.sentence.en && m.reasons.every((r) => r.label_nl && r.label_en));
    assert.equal(m.reasons.length, rec.select.length);
    for (const t of tags) assert.notEqual(selectWhyRecord(gift({ tags: tags.filter((x) => x !== t), interests, type }), q)?.id, rec.id, `${rec.id} without ${t}`);
    for (const i of interests) assert.notEqual(selectWhyRecord(gift({ tags, interests: interests.filter((x) => x !== i), type }), q)?.id, rec.id, `${rec.id} without interest ${i}`);
    if (type === 'value') assert.notEqual(selectWhyRecord(gift({ tags, interests, type: 'offer' }), q)?.id, rec.id, `${rec.id} on a Surprise`);
    // the selection changes: drop any one selection and the record no longer applies
    for (const p of prefs) assert.notEqual(selectWhyRecord(gift({ tags, interests, type }), query(prefs.filter((x) => x !== p), s2))?.id, rec.id, `${rec.id} without selection ${p}`);
    for (const dim of Object.keys(s2)) assert.notEqual(selectWhyRecord(gift({ tags, interests, type }), query(prefs, { ...s2, [dim]: [] }))?.id, rec.id, `${rec.id} without ${dim}`);
  });
}

test('library: 25 V5 candidates in the V5 priority order, unique ids', () => {
  assert.deepEqual(WHY_LIBRARY.map((r) => r.id), ['D01', 'D02', 'D11', 'D22', 'K01', 'K02', 'K05', 'K06', 'K07', 'K08', 'G01', 'D23', 'G02', 'G03', 'D04', 'D05', 'D06', 'D07', 'S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07']);
});
