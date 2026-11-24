/**
 * Mirrors BACKEND/constants/give.js — kept in sync by hand (no shared
 * package between BACKEND/ and local-gifts/, confirmed before adding this
 * file: no workspace/symlink exists, same posture as
 * src/lib/constants/gifts.js's own header comment for GIFT_TYPE/GIFT_STATUS).
 * Only the values actually needed by a shipped screen are mirrored here —
 * GIVE_RESULT_STATE/GIVE_RESULT_LABEL etc. get added by whichever later
 * task first needs them (Results, TASK 6+), not speculatively now.
 */

/** Step 1's budget selection — Query.budget in the backend's Give engine. */
export const GIVE_BUDGET = {
  UP_TO_25: 'up_to_25',
  FROM_25_TO_50: '25_to_50',
  FROM_50_TO_100: '50_to_100',
  FROM_100: '100_plus',
  ANY: 'any',
};

/** Step 2's route selector — TASK 5. A genuinely fixed enum (not taxonomy content), safe to hardcode. */
export const GIVE_ROUTE = {
  PLACE: 'place',
  CATEGORY: 'category',
  UNSURE: 'unsure',
};

/** Display order + labels for Step 1's 5 budget tiles (mock: LocalGifts_EN_01_Basics.png). */
export const GIVE_BUDGET_OPTIONS = [
  { value: GIVE_BUDGET.UP_TO_25, labelKey: 'give.basics.budget.up_to_25', fallback: 'Up to €25' },
  { value: GIVE_BUDGET.FROM_25_TO_50, labelKey: 'give.basics.budget.25_to_50', fallback: '€25–50' },
  { value: GIVE_BUDGET.FROM_50_TO_100, labelKey: 'give.basics.budget.50_to_100', fallback: '€50–100' },
  { value: GIVE_BUDGET.FROM_100, labelKey: 'give.basics.budget.100_plus', fallback: '€100+' },
  { value: GIVE_BUDGET.ANY, labelKey: 'give.basics.budget.any', fallback: "Doesn't matter" },
];

/**
 * TASK 6 — mirrors `BACKEND/constants/give.js`'s `GIVE_OVER_BUDGET_CEILING_CENTS`
 * (same mirrored-constants convention as this file's own header note).
 * Used only to render "€X over budget" copy for `over_budget_suggestion` —
 * the actual eligibility/selection of that suggestion is entirely server-
 * side (TASK 2's engine); this is display-only arithmetic on a real
 * response field (`price_cents`), not a second implementation of the rule.
 */
export const GIVE_OVER_BUDGET_CEILING_CENTS = {
  [GIVE_BUDGET.UP_TO_25]: 2500,
  [GIVE_BUDGET.FROM_25_TO_50]: 5000,
  [GIVE_BUDGET.FROM_50_TO_100]: 10000,
};

/** #52 Give 2.0 - mirrors BACKEND/services/lg.give2.service.js. Lower-exclusive / upper-inclusive bands. */
export const GIVE2_BUDGET_BAND = {
  UP_TO_25: 'up_to_25',
  FROM_25_TO_50: '25_to_50',
  FROM_50_TO_100: '50_to_100',
  FROM_100_TO_250: '100_to_250',
  OVER_250: 'over_250',
};

export const GIVE2_BUDGET_OPTIONS = [
  { value: GIVE2_BUDGET_BAND.UP_TO_25, labelKey: 'give.budget2.up_to_25', fallback: 'Up to €25' },
  { value: GIVE2_BUDGET_BAND.FROM_25_TO_50, labelKey: 'give.budget2.25_to_50', fallback: '€25–50' },
  { value: GIVE2_BUDGET_BAND.FROM_50_TO_100, labelKey: 'give.budget2.50_to_100', fallback: '€50–100' },
  { value: GIVE2_BUDGET_BAND.FROM_100_TO_250, labelKey: 'give.budget2.100_to_250', fallback: '€100–250' },
  { value: GIVE2_BUDGET_BAND.OVER_250, labelKey: 'give.budget2.over_250', fallback: 'Over €250' },
];

export const GIVE2_MAX_OUTCOMES = 3;

/** Refinement groups: the attribute-group system_key each Give group reads, and whether it is a HARD filter. */
export const GIVE2_REFINE_GROUPS = [
  { key: 'withWhom', param: 'with_whom', attrGroup: 'attrgrp_with_whom', hard: true },
  { key: 'atmosphere', param: 'atmosphere', attrGroup: 'attrgrp_vibe', hard: false },
  { key: 'experience', param: 'experience', attrGroup: 'attrgrp_experience', hard: false },
  { key: 'interest', param: 'interest', attrGroup: 'attrgrp_interest', hard: false },
  { key: 'where', param: 'where', attrGroup: 'attrgrp_where', hard: true },
  { key: 'planning', param: 'planning', attrGroup: 'attrgrp_planning', hard: true },
];

export const GIVE2_RADIUS_OPTIONS_KM = [1, 5, 10, 25]; // plus "25+" (null = no upper bound)
export const GIVE2_GIFT_TYPES = ['value', 'offer'];
