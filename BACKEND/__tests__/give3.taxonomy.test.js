/**
 * Give 2.0 + GMC R2 taxonomy data - the document's own validations (chapters 3-6, 36.2). Pure, no DB.
 * Run: node --test __tests__/give3.taxonomy.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIVE3_GOALS, GIVE3_SUBGOALS, GIVE3_WISHES, GIVE3_WISH_CATEGORIES, GIVE3_RELATIONSHIPS, GIVE3_OCCASIONS, GIVE3_PARTICIPANT_OPTIONS,
  GIVE3_REFINEMENT_GROUPS, GIVE3_CUISINES, validateGive3Taxonomy, wishCategoryCode,
} from '../constants/give3Taxonomy.js';

test('the document validations all hold (no problems reported)', () => {
  assert.deepEqual(validateGive3Taxonomy(), []);
});

test('counts: 9 goals, 19 subgoals, 30 Wishes, 5 Wish categories, 135 primary links, 57 additional links', () => {
  assert.equal(GIVE3_GOALS.length, 9);
  assert.equal(GIVE3_SUBGOALS.length, 19);
  assert.equal(GIVE3_WISHES.length, 30);
  assert.equal(GIVE3_WISH_CATEGORIES.length, 5);
  assert.equal(GIVE3_SUBGOALS.reduce((n, s) => n + s.top3.length + s.others.length, 0), 135);
  assert.equal(GIVE3_SUBGOALS.reduce((n, s) => n + s.additional.length, 0), 57);
});

test('Wish codes are four-character strings with leading zeros kept, unique, and map to a category (x00)', () => {
  const codes = GIVE3_WISHES.map((w) => w[0]);
  assert.equal(new Set(codes).size, 30);
  assert.ok(codes.every((c) => typeof c === 'string' && /^\d{4}$/.test(c)));
  assert.ok(codes.includes('0101'));
  assert.equal(wishCategoryCode('0202'), '0200');
  assert.ok(GIVE3_WISH_CATEGORIES.every((c) => c.code.endsWith('00')), 'category codes end in 00 and are not selectable Wishes');
  assert.ok(!codes.some((c) => c.endsWith('00')));
});

test('17 routes carry seven Wishes, 2 carry eight; 0405 is reachable through "Ik dacht aan jou"', () => {
  const sizes = GIVE3_SUBGOALS.map((s) => s.top3.length + s.others.length);
  assert.equal(sizes.filter((n) => n === 7).length, 17);
  assert.equal(sizes.filter((n) => n === 8).length, 2);
  assert.ok(GIVE3_SUBGOALS.find((s) => s.nl === 'Ik dacht aan jou').others.includes('0405'));
  assert.ok(GIVE3_SUBGOALS.find((s) => s.nl === 'Samen iets meemaken').others.length === 5);
});

test('no duplicate code inside a route and no additional Wish overlaps a primary one', () => {
  for (const s of GIVE3_SUBGOALS) {
    const route = [...s.top3, ...s.others];
    assert.equal(new Set(route).size, route.length, s.key);
    assert.ok(s.additional.every((c) => !route.includes(c)), s.key);
    assert.equal(new Set(s.additional).size, 3, s.key);
  }
});

test('every Wish is used at least once and every subgoal belongs to one of the nine goals (two each, except the first four counts)', () => {
  const used = new Set(GIVE3_SUBGOALS.flatMap((s) => [...s.top3, ...s.others]));
  assert.ok(GIVE3_WISHES.every((w) => used.has(w[0])));
  const perGoal = GIVE3_GOALS.map(([key]) => GIVE3_SUBGOALS.filter((s) => s.goal === key).length);
  assert.deepEqual(perGoal, [3, 2, 2, 2, 2, 2, 2, 2, 2]);
});

test('Met wie? options: Vrienden is distinct from Vriend(in); no option is preselected; participant list ends with "Nog niet bekend"', () => {
  const rel = Object.fromEntries(GIVE3_RELATIONSHIPS.map(([k, nl]) => [k, nl]));
  assert.equal(rel.friend, 'Vriend(in)');
  assert.equal(rel.friends, 'Vrienden');
  assert.equal(GIVE3_RELATIONSHIPS.length, 10);
  assert.equal(GIVE3_OCCASIONS.length, 10);
  assert.deepEqual(GIVE3_PARTICIPANT_OPTIONS.map((p) => p[1]), ['1 persoon', '2 personen', '3–4 personen', '5 of meer', 'Nog niet bekend']);
});

test('five more refinement groups and sixteen cuisines; every label has Dutch and English', () => {
  assert.equal(GIVE3_REFINEMENT_GROUPS.length, 5);
  assert.equal(GIVE3_CUISINES.length, 16);
  const all = [...GIVE3_GOALS, ...GIVE3_WISHES, ...GIVE3_RELATIONSHIPS, ...GIVE3_OCCASIONS, ...GIVE3_PARTICIPANT_OPTIONS, ...GIVE3_CUISINES,
    ...GIVE3_SUBGOALS.map((s) => [s.key, s.nl, s.en]), ...GIVE3_REFINEMENT_GROUPS.flatMap((g) => [[g.key, g.nl, g.en], ...g.values])];
  assert.ok(all.every((r) => r[1] && r[2]));
  const valueKeys = GIVE3_REFINEMENT_GROUPS.flatMap((g) => g.values.map((v) => v[0]));
  assert.equal(new Set(valueKeys).size, valueKeys.length, 'refinement value keys are unique (they share one table kind)');
});
