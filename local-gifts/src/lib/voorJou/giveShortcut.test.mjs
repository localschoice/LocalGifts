// Voor jou Q01 / Q02 -> Give click flow (00_Choice_Help_Placement_and_Click_Flow.pdf test list). Run: node --test src/lib/voorJou/giveShortcut.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { planShortcut, knownContext, suggestionContext } from './giveShortcut.js';
import { INITIAL_GIVE3_STATE as S0 } from '../give3Rules.js';
import { budgetForBand } from '../give3Budget.js';

const tax = {
  moments: ['birthday', 'just_because', 'for_myself'].map((key) => ({ key })),
  preferences: ['all', 'together', 'experience', 'food'].map((key) => ({ key })),
  relationships: ['partner', 'myself', 'someone_else'].map((key) => ({ key })),
};
const budget = budgetForBand('25_50');

test('only budget unknown: budget popup; a budget tap completes and opens Step 3', () => {
  const r = planShortcut(S0, tax, { questionId: 'Q01', option: 'together' });
  assert.equal(r.next, 'budget');
  assert.deepEqual(r.patch.preferenceKeys, ['together']);
  assert.equal(r.patch.momentKey, 'just_because');
  assert.equal(r.patch.momentNeutral, true, 'Zomaar only as neutral fallback');
  const done = planShortcut(S0, tax, { questionId: 'Q01', option: 'together', budgetBand: 'any' });
  assert.equal(done.next, 'results');
  assert.deepEqual(done.patch.budget, budgetForBand('any'), '"All budgets" is a valid budget');
});

test('known budget and nothing essential missing: Step 3 directly, budget not asked again', () => {
  const r = planShortcut({ ...S0, budget }, tax, { questionId: 'Q02', option: 'someone_else' });
  assert.equal(r.next, 'results');
  assert.equal(r.patch.budget, undefined, 'the known budget is kept, not rewritten');
  assert.equal(r.patch.relationshipKey, 'someone_else');
});

test('explicit birthday retained; Iemand verrassen is no Surprise-type and no birthday inference', () => {
  const s = { ...S0, budget, momentKey: 'birthday', occasionKey: 'birthday', giftType: null };
  const r = planShortcut(s, tax, { questionId: 'Q01', option: 'surprise' });
  assert.equal(r.patch.momentKey, 'birthday');
  assert.equal(r.patch.momentNeutral, false);
  assert.equal(r.patch.occasionKey, 'birthday');
  assert.equal('giftType' in r.patch, false, 'no Surprise-type filter');
  const fresh = planShortcut({ ...S0, budget }, tax, { questionId: 'Q01', option: 'surprise' });
  assert.equal(fresh.patch.momentKey, 'just_because', 'no birthday invented');
  assert.equal(fresh.patch.momentNeutral, true);
});

test('essential recipient unknown: Iets beleven with no occasion and no recipient asks "Voor wie?"; any neutral answer continues', () => {
  const r = planShortcut({ ...S0, budget }, tax, { questionId: 'Q01', option: 'experience' });
  assert.equal(r.next, 'recipient');
  const me = planShortcut({ ...S0, budget }, tax, { questionId: 'Q01', option: 'experience', recipient: 'myself' });
  assert.equal(me.patch.momentKey, 'for_myself');
  assert.deepEqual(me.patch.preferenceKeys, ['experience']);
  assert.equal(me.next, 'results');
  const unsure = planShortcut({ ...S0, budget }, tax, { questionId: 'Q01', option: 'experience', recipient: 'unknown' });
  assert.equal(unsure.patch.momentKey, 'just_because');
  assert.equal(unsure.patch.relationshipKey, undefined, 'recipient stays open');
});

test('optional recipient unknown: with a known gifting occasion Iets beleven does not ask the recipient', () => {
  const r = planShortcut({ ...S0, budget, momentKey: 'birthday' }, tax, { questionId: 'Q01', option: 'experience' });
  assert.equal(r.next, 'results');
  assert.equal(r.patch.momentKey, 'birthday');
});

test('Tijd voor mezelf / Voor mezelf -> Gifts for yourself; Together dropped, a gifting occasion not kept', () => {
  for (const [q, o] of [['Q01', 'me_time'], ['Q02', 'myself']]) {
    const r = planShortcut({ ...S0, budget, momentKey: 'birthday', occasionKey: 'birthday', preferenceKeys: ['together', 'food'] }, tax, { questionId: q, option: o });
    assert.equal(r.patch.momentKey, 'for_myself');
    assert.equal(r.patch.momentNeutral, false);
    assert.equal(r.patch.occasionKey, null);
    assert.equal(r.patch.relationshipKey, 'myself');
    assert.deepEqual(r.patch.preferenceKeys, ['food']);
  }
});

test('Om samen te genieten keeps a known occasion and maps to the Together interest; other-entry context is cleared', () => {
  const r = planShortcut({ ...S0, budget, momentKey: 'birthday', selectedBusinessId: 'b1', occasionPage: 'kerst' }, tax, { questionId: 'Q02', option: 'together' });
  assert.deepEqual(r.patch.preferenceKeys, ['together']);
  assert.equal(r.patch.momentKey, 'birthday');
  assert.equal(r.patch.selectedBusinessId, null);
  assert.equal(r.patch.occasionPage, null);
});

test('unknown options and missing taxonomy keys are never fabricated', () => {
  assert.equal(planShortcut(S0, tax, { questionId: 'Q01', option: 'pizza' }), null);
  assert.equal(planShortcut(S0, tax, { questionId: 'Q03', option: 'return' }), null);
  const r = planShortcut(S0, { moments: [], preferences: [], relationships: [] }, { questionId: 'Q01', option: 'together' });
  assert.equal(r.patch.momentKey, undefined);
  assert.deepEqual(r.patch.preferenceKeys, []);
});

test('known context and suggestion context come from the session only', () => {
  assert.deepEqual(knownContext(S0), { occasion: false, preference: false, recipient: false });
  assert.deepEqual(knownContext({ ...S0, momentKey: 'just_because', momentNeutral: true }), { occasion: false, preference: false, recipient: false });
  assert.equal(knownContext({ ...S0, momentKey: 'for_myself' }).recipient, true);
  assert.equal(suggestionContext({ ...S0, momentKey: 'for_myself' }), 'own');
  assert.equal(suggestionContext({ ...S0, relationshipKey: 'someone_else' }), 'gift');
  assert.equal(suggestionContext(S0), 'any');
});
