/**
 * constants/give.js
 *
 * Give (new Implementation-Ready Pack, track 01) domain constants — ported
 * 1:1 from the reference `functional_logic.py`'s enums (Route, Budget,
 * ResultState, ResultLabel, Permission) and the eligibility reason codes
 * from `GIVE_FUNCTIONAL_SPEC.md` §4 / `localgifts_give_contract.json`'s
 * `eligibilityContract.reasonCodes`. Mirrors constants/localgifts.js's own
 * "all enum/config values live here, nowhere else" convention.
 */

/** How the customer entered Step 2 — Query.route in the Python reference. */
export const GIVE_ROUTE = {
  PLACE: 'place',
  CATEGORY: 'category',
  UNSURE: 'unsure',
};

export const GIVE_ROUTES = Object.values(GIVE_ROUTE);

/** Step 1's budget selection — Query.budget in the Python reference. */
export const GIVE_BUDGET = {
  UP_TO_25: 'up_to_25',
  FROM_25_TO_50: '25_to_50',
  FROM_50_TO_100: '50_to_100',
  FROM_100: '100_plus',
  ANY: 'any',
};

export const GIVE_BUDGETS = Object.values(GIVE_BUDGET);

/** Active relevance tier / screen-state — ResultState in the Python reference. */
export const GIVE_RESULT_STATE = {
  PREFERENCES: '3',
  CHOSEN_PLACE: '3A',
  BROAD: '3B',
  PARTIAL: '3C',
  NO_BUDGET: '3D',
  NO_STRONG_MATCH: '3E',
};

/** ResultLabel in the Python reference. */
export const GIVE_RESULT_LABEL = {
  BEST_MATCH: 'best_match',
  GOOD_OPTIONS: 'good_options',
};

/** Near me's OS permission outcome — Permission in the Python reference. */
export const GIVE_PERMISSION = {
  GRANTED: 'granted',
  DENIED: 'denied',
  UNAVAILABLE: 'unavailable',
};

/**
 * Hard eligibility reason codes — spec §4 / contract `eligibilityContract.reasonCodes`.
 * An empty array from `eligibilityReasons()` means hard-eligible.
 */
export const GIVE_ELIGIBILITY_REASON = {
  BUSINESS_NOT_LIVE: 'BUSINESS_NOT_LIVE',
  GIFT_NOT_LIVE: 'GIFT_NOT_LIVE',
  OUTSIDE_VALIDITY: 'OUTSIDE_VALIDITY',
  NOT_SELLABLE: 'NOT_SELLABLE',
  INVALID_PRICE: 'INVALID_PRICE',
  INVALID_LOCATION: 'INVALID_LOCATION',
  MATCHING_INCOMPLETE: 'MATCHING_INCOMPLETE',
  INACTIVE_CATEGORY: 'INACTIVE_CATEGORY',
  OUTSIDE_RADIUS: 'OUTSIDE_RADIUS',
  WRONG_BUSINESS: 'WRONG_BUSINESS',
};

/**
 * Budget band boundaries — contract `budgetContract.bands`. Both ends of a
 * shared boundary are inclusive (e.g. exactly 2500 qualifies for both
 * `up_to_25` and `25_to_50`) — see `isWithinBudget()` in lg.give.service.js.
 */
export const GIVE_BUDGET_BANDS = {
  [GIVE_BUDGET.UP_TO_25]: { min: 1, max: 2500 },
  [GIVE_BUDGET.FROM_25_TO_50]: { min: 2500, max: 5000 },
  [GIVE_BUDGET.FROM_50_TO_100]: { min: 5000, max: 10000 },
  [GIVE_BUDGET.FROM_100]: { min: 10000, max: null },
  [GIVE_BUDGET.ANY]: { min: 1, max: null },
};

/**
 * Over-budget recovery ceilings — only bands with a finite upper bound get
 * a "closest relevant over-budget" recovery candidate (contract
 * `overBudgetContract.onlyForFiniteUpperBound`).
 */
export const GIVE_OVER_BUDGET_CEILING_CENTS = {
  [GIVE_BUDGET.UP_TO_25]: 2500,
  [GIVE_BUDGET.FROM_25_TO_50]: 5000,
  [GIVE_BUDGET.FROM_50_TO_100]: 10000,
};

/**
 * Review-doc item 15 ("Give Flow — Reason, Gift Wishes & Admin Selection")
 * — the "What would make them happy?" question's 10 fixed wish options, in
 * the client's own required display order. Deliberately a hardcoded
 * constant, NOT a `give_taxonomy_items` row group: the spec calls for an
 * exact, non-reorderable 10-item list ("use these options in this order"),
 * unlike every existing taxonomy group (category/preference/occasion),
 * which is admin-editable (Taxonomy Settings — add/reorder/deactivate).
 * Putting wishes in that same table would make them editable there too
 * unless deliberately excluded — a real design fork, not worth the
 * complexity for a fixed list the client explicitly doesn't want editable.
 * `gift_give_wishes` (migration 171) stores `wish_key` as plain
 * CHECK-constrained text referencing these keys directly — no join to
 * `give_taxonomy_items`, no UUID indirection needed.
 */
export const GIVE_WISH = {
  SWITCH_OFF: 'switch_off',
  QUALITY_TIME: 'quality_time',
  EVENING_TAKEN_CARE_OF: 'evening_taken_care_of',
  TREAT_THEMSELVES: 'treat_themselves',
  SOMETHING_DIFFERENT: 'something_different',
  MOMENT_TO_SELF: 'moment_to_self',
  FRESH_LOOK: 'fresh_look',
  JOB_SORTED: 'job_sorted',
  HOBBY: 'hobby',
  HOME_NICER: 'home_nicer',
};

// Fixed display order — the first 6 are shown initially, the remaining 4
// behind "More ideas" (local-gifts' own UI concern; this array's order is
// the single source of truth both the customer picker and the admin
// checkbox section iterate over).
export const GIVE_WISHES = [
  { key: GIVE_WISH.SWITCH_OFF, label_nl: 'Even nergens aan hoeven denken', label_en: 'A chance to switch off' },
  { key: GIVE_WISH.QUALITY_TIME, label_nl: 'Eindelijk weer iets samen doen', label_en: 'Quality time together' },
  { key: GIVE_WISH.EVENING_TAKEN_CARE_OF, label_nl: 'Een avond alles uit handen', label_en: 'An evening taken care of' },
  { key: GIVE_WISH.TREAT_THEMSELVES, label_nl: 'Iets wat ze zichzelf nooit gunnen', label_en: "A treat they wouldn't buy themselves" },
  { key: GIVE_WISH.SOMETHING_DIFFERENT, label_nl: 'Een keer iets totaal anders', label_en: 'Something completely different' },
  { key: GIVE_WISH.MOMENT_TO_SELF, label_nl: 'Een klein moment voor zichzelf', label_en: 'A little moment to themselves' },
  { key: GIVE_WISH.FRESH_LOOK, label_nl: 'Een frisse look, een goed gevoel', label_en: 'A fresh look and a confidence boost' },
  { key: GIVE_WISH.JOB_SORTED, label_nl: 'Eindelijk dat klusje geregeld', label_en: 'That one job finally sorted' },
  { key: GIVE_WISH.HOBBY, label_nl: 'Meer doen met hun hobby', label_en: 'Enjoying their hobby even more' },
  { key: GIVE_WISH.HOME_NICER, label_nl: 'Thuis nóg fijner maken', label_en: 'Make home feel even nicer' },
];

export const GIVE_WISH_KEYS = GIVE_WISHES.map((w) => w.key);

// The first N wishes shown before "More ideas" reveals the rest — spec:
// "Initially show the first six options."
export const GIVE_WISHES_INITIAL_COUNT = 6;

// Spec: "Allow up to three selections per Gift" (admin tagging side).
export const GIVE_WISHES_MAX_PER_GIFT = 3;

// #52 Gift Matching Center - "How do you know the recipient?" (optional). Other / skipped is neutral: no relationship bonus.
export const GIVE_RELATIONSHIPS = [
  { key: 'partner', label_nl: 'Partner', label_en: 'Partner' },
  { key: 'friend', label_nl: 'Vriend(in)', label_en: 'Friend' },
  { key: 'family', label_nl: 'Familie', label_en: 'Family' },
  { key: 'colleague', label_nl: 'Collega', label_en: 'Colleague' },
  { key: 'other', label_nl: 'Anders', label_en: 'Other' },
];
export const GIVE_RELATIONSHIP_KEYS = GIVE_RELATIONSHIPS.map((r) => r.key);
/** Relationships that can carry attribute mappings (Other is neutral). */
export const GIVE_MAPPABLE_RELATIONSHIP_KEYS = ['partner', 'friend', 'family', 'colleague'];
export const GIVE_LINK_TARGET_TYPES = ['goal', 'goal_wish', 'outcome', 'relationship'];
