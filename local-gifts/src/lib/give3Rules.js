/**
 * Give 2.0 (R2) - pure selection rules for the new journey. No React, no store, no I/O: every function takes the current
 * state object and returns a PARTIAL state to merge (or `null` / `{ refused }` when the action is refused / a no-op). The
 * Zustand store (stores/give3Store.js) just calls these, which is what makes them unit-testable (give3Rules.test.mjs).
 *
 * State holds stable keys/codes only, never display labels. Wish identity is the 4-char STRING code ("0101").
 */
import { budgetForBand, normalizeBudget } from './give3Budget.js';

export const MAX_EXPLICIT_WISHES = 5;
export const PARTICIPANT_KEYS = ['one', 'two', 'three_four', 'five_plus', 'unknown'];
/** The refinement groups that hold an array of keys (groups 2-6 of the journey). */
export const MULTI_GROUPS = { vibe: 'vibeKeys', interest: 'interestKeys', where: 'whereKeys', planning: 'planningKeys', gift_kind: 'giftKindKeys' };
/** The interest value that unlocks the cuisines list. */
export const CUISINE_PARENT_KEY = 'good_food';

export const INITIAL_GIVE3_STATE = {
  entryType: 'help_me_choose',
  entrySource: null,
  // LocalGifts 1.0: one of the nine Moments, and the preference chips. `preferenceKeys: []` IS "Everything" (selected by default).
  momentKey: null,
  // Voor jou shortcut (Haarlem pilot): true while momentKey is Zomaar only as a neutral stand-in for an unknown occasion; the match then
  // does not narrow on it (hooks/useGive3.js). Any explicit Moment / occasion choice clears it.
  momentNeutral: false,
  preferenceKeys: [],
  goalKey: null,
  subgoalKey: null,
  explicitWishCodes: [],
  relationshipKey: null,
  occasionKey: null,
  // #72 (24 Nov 2026): the Give Home occasion page this journey started from (e.g. 'kerst'); the results then use that page's layout + hero
  occasionPage: null,
  participantCount: null,
  buyerJoining: null, // tri-state: null (unknown) | true. NEVER false.
  vibeKeys: [],
  interestKeys: [],
  whereKeys: [],
  planningKeys: [],
  giftKindKeys: [],
  cuisineKeys: [],
  // UI-C02 (16 Nov, supersedes the 13 Nov "Alles" default): no budget for a genuinely new visitor; the rest of Step 2 appears only
  // after an explicit choice ("Geen voorkeur" included). A returning visitor keeps theirs (sessionStorage).
  budget: null,
  taxonomyVersion: null,
  // Chapter 24.8: the Gift the customer opened from the results (so Give context survives Gift Details and Back) + the results view they were on.
  selectedGiftId: null,
  resultsCategoryId: null,
  // Entry H: results restricted to ONE Business (independent of the search location; cleared explicitly by the customer).
  selectedBusinessId: null,
  // Give 1.0 Step 2 "Specifieke voorkeuren" (lib/give3Step2.js): option keys per dimension + the single-select Gift Type.
  step2: { offer: [], cuisine: [], diet: [], environment: [], accessibility: [], facility: [], service: [] }, // no "Met wie?" (removed 26 Nov 2026)
  giftType: null,
};

const toggle = (list, key) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

// ---- Moment + preference chips (LocalGifts 1.0) ----------------------------

/** Single-select; every other answer (budget, chips, location) is kept when the Moment changes. */
export function selectMoment(state, momentKey) {
  return { momentKey: !momentKey || state.momentKey === momentKey ? null : momentKey, momentNeutral: false };
}

/**
 * Chip rules: Everything is the default and means "no specific chip". Picking a specific chip deselects Everything; unpicking the last
 * specific chip selects Everything again. Choosing Everything clears every specific chip. Several specific chips combine with OR.
 */
export function togglePreference(state, key) {
  if (!key) return null;
  if (key === 'all') return { preferenceKeys: [] };
  return { preferenceKeys: toggle(state.preferenceKeys, key) };
}
export const isEverythingSelected = (state) => state.preferenceKeys.length === 0;

/** The Moment an occasion belongs to (`moments[].occasion_keys`), or null. A specific occasion preselects it; the occasion stays separate context. */
export function momentForOccasion(tax, occasionKey) {
  const ms = tax?.moments ?? [];
  // direct link first, then a Step 1 refinement chip (ONE MASTER 13 Nov: Kerst -> Feestdagen, Nieuwe baan -> its first parent)
  return (ms.find((m) => (m.occasion_keys ?? []).includes(occasionKey)) ?? ms.find((m) => (m.refinement_keys ?? []).includes(occasionKey)))?.key ?? null;
}

// ---- Goal / subgoal -------------------------------------------------------

/** Selecting the selected goal unselects it. Changing goal clears ONLY the subgoal (never Wishes/budget/refinements). */
export function selectGoal(state, goalKey) {
  if (!goalKey || state.goalKey === goalKey) return { goalKey: null, subgoalKey: null };
  return { goalKey, subgoalKey: null };
}

/** `parentGoalKey` is the subgoal's canonical parent goal. Selecting the selected subgoal unselects it; Wishes are never touched. */
export function selectSubgoal(state, subgoalKey, parentGoalKey) {
  if (!subgoalKey || state.subgoalKey === subgoalKey) return { subgoalKey: null };
  return { subgoalKey, goalKey: parentGoalKey ?? state.goalKey };
}

// ---- Wishes ---------------------------------------------------------------

/**
 * Toggle an explicit Wish by its 4-char string code. Returns `{ patch }` or `{ refused: 'max' | 'invalid' }`.
 * Removing is always allowed; adding a 6th is refused (the UI shows a message until one is removed).
 */
export function toggleWish(state, code, max = MAX_EXPLICIT_WISHES) {
  if (typeof code !== 'string' || !code) return { refused: 'invalid' };
  if (state.explicitWishCodes.includes(code)) return { patch: { explicitWishCodes: state.explicitWishCodes.filter((c) => c !== code) } };
  if (state.explicitWishCodes.length >= max) return { refused: 'max' };
  return { patch: { explicitWishCodes: [...state.explicitWishCodes, code] } };
}

// ---- Met wie? -------------------------------------------------------------

/** Single-select, unselectable, independent of every other field. */
export function setRelationship(state, key) {
  return { relationshipKey: !key || state.relationshipKey === key ? null : key };
}
export function setOccasion(state, key) {
  return { occasionKey: !key || state.occasionKey === key ? null : key };
}
/** Participant count: single-select, unselectable, NEVER derived from relationship or "buyer joining". */
export function setParticipantCount(state, key) {
  if (!key || state.participantCount === key || !PARTICIPANT_KEYS.includes(key)) return { participantCount: null };
  return { participantCount: key };
}
/** Tri-state: checked -> true; unchecked -> null (unknown), never false. */
export function setBuyerJoining(checked) {
  return { buyerJoining: checked ? true : null };
}

// ---- Refinement groups ----------------------------------------------------

/** Multi-select toggle for groups vibe/interest/where/planning/gift_kind. Deselecting "good_food" clears every cuisine. */
export function toggleRefinement(state, groupKey, valueKey) {
  const field = MULTI_GROUPS[groupKey];
  if (!field || !valueKey) return null;
  const next = toggle(state[field], valueKey);
  const patch = { [field]: next };
  if (groupKey === 'interest' && valueKey === CUISINE_PARENT_KEY && !next.includes(CUISINE_PARENT_KEY)) patch.cuisineKeys = [];
  return patch;
}

/** Cuisines are only selectable while good_food is selected. */
export function toggleCuisine(state, cuisineKey) {
  if (!cuisineKey || !state.interestKeys.includes(CUISINE_PARENT_KEY)) return null;
  return { cuisineKeys: toggle(state.cuisineKeys, cuisineKey) };
}

export function clearRefinementGroup(state, groupKey) {
  if (groupKey === 'who') return { relationshipKey: null, occasionKey: null, participantCount: null, buyerJoining: null };
  const field = MULTI_GROUPS[groupKey];
  if (!field) return null;
  return groupKey === 'interest' ? { interestKeys: [], cuisineKeys: [] } : { [field]: [] };
}

/** Budget is mandatory, so tapping the chosen band again keeps it; change it by picking another. */
export function setBudgetBand(state, bandKey) {
  const b = budgetForBand(bandKey);
  return b ? { budget: b } : null;
}

/** Whether "Met wie?" counts as filled: any of its four parts holds an explicit value. */
export function isWhoFilled(state) {
  return !!(state.relationshipKey || state.occasionKey || state.participantCount || state.buyerJoining === true);
}

/** Groups with at least one explicit value, in journey order: who, vibe, interest, where, planning, gift_kind. */
export function filledGroups(state) {
  const out = [];
  if (isWhoFilled(state)) out.push('who');
  for (const [g, f] of Object.entries(MULTI_GROUPS)) {
    if (state[f].length > 0 || (g === 'interest' && state.cuisineKeys.length > 0)) out.push(g);
  }
  return out;
}

// ---- Taxonomy helpers -----------------------------------------------------

/** Lookup tables of every currently-valid key in a taxonomy3 payload. */
export function taxonomyIndex(tax) {
  const goals = new Map();
  const subgoals = new Map(); // key -> parent goal key
  for (const g of tax?.goals ?? []) {
    goals.set(g.key, g);
    for (const s of g.subgoals ?? []) subgoals.set(s.key, g.key);
  }
  const wishes = new Map();
  for (const w of tax?.wishes ?? []) wishes.set(w.code, w);
  const groupValues = {};
  const cuisines = new Set();
  for (const grp of tax?.refinement_groups ?? []) {
    groupValues[grp.key] = new Set((grp.values ?? []).map((v) => v.key));
    for (const v of grp.values ?? []) for (const c of v.cuisines ?? []) cuisines.add(c.key);
  }
  const keys = (arr) => new Set((arr ?? []).map((x) => x.key));
  return { moments: keys(tax?.moments), preferences: keys((tax?.preferences ?? []).filter((p) => !p.is_all)), goals, subgoals, wishes, groupValues, cuisines, relationships: keys(tax?.relationships), occasions: keys(tax?.occasions), participants: keys(tax?.participant_options) };
}

/**
 * Stale-session safety: drop every stored key that no longer exists in the taxonomy (silently, keeping valid ones),
 * clear a subgoal that does not belong to the stored goal, and clear cuisines when good_food is gone. Returns a patch
 * (always stamping the current taxonomyVersion).
 */
export function pruneToTaxonomy(state, tax) {
  if (!tax) return {};
  const idx = taxonomyIndex(tax);
  const patch = { taxonomyVersion: tax.taxonomyVersion ?? null };

  if (state.momentKey && !idx.moments.has(state.momentKey)) patch.momentKey = null;
  const prefs = state.preferenceKeys.filter((k) => idx.preferences.has(k));
  if (prefs.length !== state.preferenceKeys.length) patch.preferenceKeys = prefs;

  if (state.goalKey && !idx.goals.has(state.goalKey)) {
    patch.goalKey = null;
    patch.subgoalKey = null;
  } else if (state.subgoalKey) {
    const parent = idx.subgoals.get(state.subgoalKey);
    if (!parent || (state.goalKey && parent !== state.goalKey)) patch.subgoalKey = null;
  }
  const wishes = state.explicitWishCodes.filter((c) => idx.wishes.has(c)).slice(0, MAX_EXPLICIT_WISHES);
  if (wishes.length !== state.explicitWishCodes.length) patch.explicitWishCodes = wishes;
  if (state.relationshipKey && !idx.relationships.has(state.relationshipKey)) patch.relationshipKey = null;
  if (state.occasionKey && !idx.occasions.has(state.occasionKey)) patch.occasionKey = null;
  if (state.participantCount && !idx.participants.has(state.participantCount)) patch.participantCount = null;
  for (const [g, f] of Object.entries(MULTI_GROUPS)) {
    const set = idx.groupValues[g] ?? new Set();
    const kept = state[f].filter((k) => set.has(k));
    if (kept.length !== state[f].length) patch[f] = kept;
  }
  const interest = 'interestKeys' in patch ? patch.interestKeys : state.interestKeys;
  const cuisines = interest.includes(CUISINE_PARENT_KEY) ? state.cuisineKeys.filter((k) => idx.cuisines.has(k)) : [];
  if (cuisines.length !== state.cuisineKeys.length) patch.cuisineKeys = cuisines;
  if (state.budget && !normalizeBudget(state.budget)) patch.budget = null;
  return patch;
}

/**
 * Direct entries (?goal / ?subgoal / ?wish / ?occasion). Invalid keys are ignored silently; every valid param is applied.
 * `?wish` never fabricates a goal/subgoal; `?occasion` never selects a goal/subgoal/Wish/relationship. Returns a patch or null.
 */
export function applyEntryParams(state, params, tax) {
  const idx = taxonomyIndex(tax);
  const patch = {};
  let type = null;
  const { goal: goalP, subgoal: subP, wish: wishP, occasion: occP, business: bizP, moment: momentP } = params;
  if (momentP && idx.moments.has(momentP)) {
    patch.momentKey = momentP;
    type = 'moment';
  }
  if (goalP && idx.goals.has(goalP)) {
    patch.goalKey = goalP;
    patch.subgoalKey = null;
    type = 'goal';
  }
  if (subP && idx.subgoals.has(subP)) {
    patch.subgoalKey = subP;
    patch.goalKey = idx.subgoals.get(subP);
    type = 'subgoal';
  }
  if (wishP && idx.wishes.has(wishP)) {
    const cur = state.explicitWishCodes;
    if (!cur.includes(wishP) && cur.length < MAX_EXPLICIT_WISHES) patch.explicitWishCodes = [...cur, wishP];
    type = type ?? 'wish';
  }
  if (occP && idx.occasions.has(occP)) {
    patch.occasionKey = occP;
    // A specific occasion (Christmas, Mother's Day, ...) preselects its Moment, unless a Moment was named explicitly.
    const occMoment = momentForOccasion(tax, occP);
    if (occMoment && !patch.momentKey) patch.momentKey = occMoment;
    type = type ?? 'occasion';
  }
  if (!type) return null;
  // ONE MASTER 13 Nov §02 / UI-C02: a new entry starts Step 2 clean (no budget yet, Interests Alles, no specific preferences); an unrelated entry
  // never silently carries the filters of an earlier journey.
  if (type === 'moment' || type === 'occasion') Object.assign(patch, { momentNeutral: false, budget: null, preferenceKeys: [], step2: { ...INITIAL_GIVE3_STATE.step2 }, giftType: null });
  patch.entryType = type;
  patch.entrySource = type === 'moment' ? momentP : type === 'goal' ? goalP : type === 'subgoal' ? subP : type === 'wish' ? wishP : type === 'business' ? bizP : occP;
  return patch;
}
