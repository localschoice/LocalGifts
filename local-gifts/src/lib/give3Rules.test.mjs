import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_GIVE3_STATE as S0, selectGoal, selectSubgoal, toggleWish, setRelationship, setParticipantCount, setBuyerJoining, toggleRefinement, toggleCuisine, pruneToTaxonomy, applyEntryParams, filledGroups, clearRefinementGroup } from './give3Rules.js';
import { GIVE3_BUDGET_BANDS, budgetForBand, normalizeBudget } from './give3Budget.js';

const tax = {
  taxonomyVersion: 'v2',
  goals: [
    { key: 'love', subgoals: [{ key: 'romantic_gesture' }] },
    { key: 'celebrate', subgoals: [{ key: 'birthday' }] },
  ],
  wishes: ['0101', '0202', '0301', '0302', '0303', '0304'].map((code) => ({ code })),
  relationships: [{ key: 'partner' }, { key: 'friends' }],
  occasions: [{ key: 'christmas' }],
  participant_options: ['one', 'two', 'three_four', 'five_plus', 'unknown'].map((key) => ({ key })),
  refinement_groups: [
    { key: 'vibe', values: [{ key: 'cosy' }] },
    { key: 'interest', values: [{ key: 'good_food', cuisines: [{ key: 'italian' }, { key: 'thai' }] }, { key: 'sport' }] },
    { key: 'where', values: [{ key: 'outdoors' }] },
    { key: 'planning', values: [{ key: 'weekend' }] },
    { key: 'gift_kind', values: [{ key: 'experience' }] },
  ],
};
const merge = (s, p) => ({ ...s, ...p });

test('goal change clears subgoal only', () => {
  let s = merge(S0, { goalKey: 'celebrate', subgoalKey: 'birthday', explicitWishCodes: ['0101'], budget: budgetForBand('any'), vibeKeys: ['cosy'] });
  s = merge(s, selectGoal(s, 'love'));
  assert.equal(s.goalKey, 'love');
  assert.equal(s.subgoalKey, null);
  assert.deepEqual(s.explicitWishCodes, ['0101']);
  assert.equal(s.budget.bandKey, 'any');
  assert.deepEqual(s.vibeKeys, ['cosy']);
  s = merge(s, selectGoal(s, 'love'));
  assert.equal(s.goalKey, null);
});

test('subgoal selects parent, never clears wishes', () => {
  let s = merge(S0, { explicitWishCodes: ['0202'] });
  s = merge(s, selectSubgoal(s, 'birthday', 'celebrate'));
  assert.equal(s.goalKey, 'celebrate');
  assert.deepEqual(s.explicitWishCodes, ['0202']);
  s = merge(s, selectSubgoal(s, 'birthday', 'celebrate'));
  assert.equal(s.subgoalKey, null);
  assert.deepEqual(s.explicitWishCodes, ['0202']);
});

test('max 5 wishes, 6th refused, removal allowed', () => {
  let s = S0;
  for (const c of ['0101', '0202', '0301', '0302', '0303']) s = merge(s, toggleWish(s, c).patch);
  assert.equal(s.explicitWishCodes.length, 5);
  assert.equal(toggleWish(s, '0304').refused, 'max');
  s = merge(s, toggleWish(s, '0101').patch);
  assert.equal(s.explicitWishCodes.length, 4);
  assert.equal(toggleWish(s, '0304').patch.explicitWishCodes.at(-1), '0304');
});

test('met wie parts are independent; joining is tri-state', () => {
  let s = merge(S0, setRelationship(S0, 'friends'));
  assert.equal(s.participantCount, null);
  s = merge(s, setBuyerJoining(true));
  assert.equal(s.participantCount, null);
  assert.equal(s.buyerJoining, true);
  s = merge(s, setParticipantCount(s, 'two'));
  s = merge(s, setBuyerJoining(true));
  assert.equal(s.participantCount, 'two');
  s = merge(s, setBuyerJoining(false));
  assert.equal(s.buyerJoining, null);
  s = merge(s, setRelationship(s, 'friends'));
  assert.equal(s.relationshipKey, null);
  assert.equal(s.participantCount, 'two');
});

test('cuisines only with good_food and clear when removed', () => {
  assert.equal(toggleCuisine(S0, 'italian'), null);
  let s = merge(S0, toggleRefinement(S0, 'interest', 'good_food'));
  s = merge(s, toggleCuisine(s, 'italian'));
  assert.deepEqual(s.cuisineKeys, ['italian']);
  s = merge(s, toggleRefinement(s, 'interest', 'sport'));
  assert.deepEqual(s.cuisineKeys, ['italian']);
  s = merge(s, toggleRefinement(s, 'interest', 'good_food'));
  assert.deepEqual(s.cuisineKeys, []);
  assert.deepEqual(s.interestKeys, ['sport']);
  s = merge(s, clearRefinementGroup(s, 'who'));
  assert.equal(s.buyerJoining, null);
});

test('filledGroups counts explicit values only', () => {
  assert.deepEqual(filledGroups(S0), []);
  const s = merge(S0, { occasionKey: 'christmas', vibeKeys: ['cosy'], participantCount: 'unknown' });
  assert.deepEqual(filledGroups(s), ['who', 'vibe']);
});

test('budget cents are exact', () => {
  const m = Object.fromEntries(GIVE3_BUDGET_BANDS.map((b) => [b.key, [b.minCents, b.maxCents]]));
  assert.deepEqual(m, { up_to_25: [1, 2500], '25_50': [2501, 5000], '50_100': [5001, 10000], '100_plus': [10001, null], any: [1, null] });
  assert.equal(budgetForBand('nope'), null);
  assert.equal(normalizeBudget({ bandKey: 'any', minCents: 1, maxCents: 5 }), null);
  assert.equal(normalizeBudget(budgetForBand('any')).maxCents, null);
});

test('prune drops stale keys, keeps valid', () => {
  const s = merge(S0, { goalKey: 'gone', subgoalKey: 'birthday', explicitWishCodes: ['0101', '9999'], vibeKeys: ['cosy', 'old'], interestKeys: ['sport'], cuisineKeys: ['italian'], relationshipKey: 'x', occasionKey: 'christmas', budget: { bandKey: 'any', minCents: 1, maxCents: 9 } });
  const p = pruneToTaxonomy(s, tax);
  assert.equal(p.goalKey, null);
  assert.equal(p.subgoalKey, null);
  assert.deepEqual(p.explicitWishCodes, ['0101']);
  assert.deepEqual(p.vibeKeys, ['cosy']);
  assert.deepEqual(p.cuisineKeys, []);
  assert.equal(p.relationshipKey, null);
  assert.equal(p.occasionKey, undefined);
  assert.equal(p.budget, null);
  assert.equal(p.taxonomyVersion, 'v2');
});

test('entry params', () => {
  assert.equal(applyEntryParams(S0, { goal: 'nope' }, tax), null);
  let p = applyEntryParams(S0, { wish: '0202' }, tax);
  assert.deepEqual(p.explicitWishCodes, ['0202']);
  assert.equal(p.goalKey, undefined);
  assert.equal(p.entryType, 'wish');
  p = applyEntryParams(S0, { subgoal: 'birthday' }, tax);
  assert.equal(p.goalKey, 'celebrate');
  assert.equal(p.subgoalKey, 'birthday');
  p = applyEntryParams(S0, { goal: 'love' }, tax);
  assert.equal(p.goalKey, 'love');
  assert.equal(p.subgoalKey, null);
  p = applyEntryParams(S0, { occasion: 'christmas' }, tax);
  assert.equal(p.occasionKey, 'christmas');
  assert.equal(p.goalKey, undefined);
  assert.equal(p.relationshipKey, undefined);
});

test('a ?business=<uuid> link no longer restricts the journey (the "only from this place" option was removed, 26 Oct review)', async () => {
  const rules = await import('./give3Rules.js');
  const tax = { goals: [], wishes: [], occasions: [{ key: 'christmas' }], relationships: [], participant_options: [], refinement_groups: [] };
  const uuid = '11111111-2222-3333-4444-555555555555';
  assert.equal(rules.applyEntryParams(rules.INITIAL_GIVE3_STATE, { business: uuid }, tax), null);
  const withOcc = rules.applyEntryParams(rules.INITIAL_GIVE3_STATE, { business: uuid, occasion: 'christmas' }, tax);
  assert.equal(withOcc.entryType, 'occasion');
  assert.equal(withOcc.selectedBusinessId, undefined);
});

// ─── LocalGifts 1.0: Moments + preference chips ─────────────────────────────
test('1.0 Moment: single-select, tapping the chosen one again clears it, budget and chips are untouched', async () => {
  const rules = await import('./give3Rules.js');
  let s = { ...rules.INITIAL_GIVE3_STATE, budget: { bandKey: 'any' }, preferenceKeys: ['food'] };
  s = { ...s, ...rules.selectMoment(s, 'birthday') };
  assert.equal(s.momentKey, 'birthday');
  s = { ...s, ...rules.selectMoment(s, 'love') };
  assert.equal(s.momentKey, 'love');
  assert.deepEqual(s.preferenceKeys, ['food']);
  assert.equal(s.budget.bandKey, 'any');
  assert.equal(rules.selectMoment(s, 'love').momentKey, null);
});

test('1.0 chips: Everything is the default; a specific chip deselects it; the last one removed brings it back; OR = several chips', async () => {
  const rules = await import('./give3Rules.js');
  let s = rules.INITIAL_GIVE3_STATE;
  assert.equal(rules.isEverythingSelected(s), true);
  s = { ...s, ...rules.togglePreference(s, 'food') };
  assert.equal(rules.isEverythingSelected(s), false);
  s = { ...s, ...rules.togglePreference(s, 'relax') };
  assert.deepEqual(s.preferenceKeys, ['food', 'relax']);
  s = { ...s, ...rules.togglePreference(s, 'food') };
  assert.deepEqual(s.preferenceKeys, ['relax']);
  s = { ...s, ...rules.togglePreference(s, 'relax') };
  assert.equal(rules.isEverythingSelected(s), true);
  s = { ...s, ...rules.togglePreference(s, 'sport') };
  s = { ...s, ...rules.togglePreference(s, 'all') };
  assert.deepEqual(s.preferenceKeys, []);
});

test('1.0 a specific occasion preselects its Moment but stays separate context; an explicit ?moment wins; stale keys are pruned', async () => {
  const rules = await import('./give3Rules.js');
  const tax = { moments: [{ key: 'holidays', occasion_keys: ['christmas'] }, { key: 'birthday', occasion_keys: ['birthday'] }], preferences: [{ key: 'all', is_all: true }, { key: 'food' }], occasions: [{ key: 'christmas' }, { key: 'birthday' }], goals: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [] };
  const viaOccasion = rules.applyEntryParams(rules.INITIAL_GIVE3_STATE, { occasion: 'christmas' }, tax);
  assert.equal(viaOccasion.momentKey, 'holidays');
  assert.equal(viaOccasion.occasionKey, 'christmas');
  const explicit = rules.applyEntryParams(rules.INITIAL_GIVE3_STATE, { moment: 'birthday', occasion: 'christmas' }, tax);
  assert.equal(explicit.momentKey, 'birthday');
  assert.equal(explicit.occasionKey, 'christmas');
  const pruned = rules.pruneToTaxonomy({ ...rules.INITIAL_GIVE3_STATE, momentKey: 'gone', preferenceKeys: ['food', 'gone'] }, tax);
  assert.equal(pruned.momentKey, null);
  assert.deepEqual(pruned.preferenceKeys, ['food']);
});
