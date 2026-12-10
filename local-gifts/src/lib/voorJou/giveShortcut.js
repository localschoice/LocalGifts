/**
 * Haarlem pilot "Voor jou" - Q01 / Q02 click flow into the EXISTING Give journey (00_Choice_Help_Placement_and_Click_Flow.pdf).
 * Pure: takes the current Give answers (stores/give3Store.js) + the loaded taxonomy3 and returns the patch to apply plus the one thing
 * still missing. No React, no store, no I/O (tested in giveShortcut.test.mjs).
 *
 *   - Only the clicked option and compatible known session values are used; nothing comes from the profile or earlier recipients.
 *   - A known (explicit) occasion / Moment is kept, e.g. Verjaardag. An unknown occasion becomes Zomaar as a NEUTRAL fallback
 *     (momentNeutral: the match does not narrow on it).
 *   - "Tijd voor mezelf" / "Voor mezelf" = Gifts for yourself (Moment for_myself). "Iemand verrassen" / "Voor iemand anders" = a Gift for
 *     someone else (relationship someone_else); never a Surprise-type filter and never a birthday.
 *   - "Samen genieten" / "Om samen te genieten" = the existing Together interest (verified for two). "Iets beleven" = Experience interest.
 *   - Asked only when essential: the recipient for "Iets beleven" when neither an occasion nor the recipient is known (it decides between
 *     Gifts for yourself and gifting), then the budget when it alone is unknown. Otherwise Step 3 opens directly.
 */
import { budgetForBand, normalizeBudget } from '../give3Budget.js';

export const SHORTCUT_OPTIONS = {
  Q01: ['together', 'experience', 'me_time', 'surprise'],
  Q02: ['myself', 'someone_else', 'together'],
};
/** The neutral answers of the conditional "Voor wie zoek je iets?" step. */
export const RECIPIENT_ANSWERS = ['myself', 'someone_else', 'unknown'];

const NEUTRAL_MOMENT = 'just_because';
const SELF_MOMENT = 'for_myself';
const has = (list, key) => (list ?? []).some((x) => x.key === key);

/** The Moment the session explicitly chose (a neutral Zomaar does not count). */
export function knownMoment(s) {
  return s.momentKey && !s.momentNeutral ? s.momentKey : null;
}

/** What the session already knows, for the question choice (Q01 asks the mood / occasion, Q02 the recipient). */
export function knownContext(s) {
  return {
    occasion: !!(knownMoment(s) || s.occasionKey),
    preference: (s.preferenceKeys ?? []).length > 0,
    recipient: !!(s.relationshipKey || s.momentKey === SELF_MOMENT),
  };
}

/** Which Voor jou suggestion context the session implies: 'own' (for yourself), 'gift' (for someone else) or 'any'. */
export function suggestionContext(s) {
  if (s.momentKey === SELF_MOMENT || s.relationshipKey === 'myself') return 'own';
  if (s.relationshipKey || (knownMoment(s) && knownMoment(s) !== SELF_MOMENT)) return 'gift';
  return 'any';
}

function withMoment(patch, tax, key, neutral) {
  if (!has(tax?.moments, key)) return patch;
  return { ...patch, momentKey: key, momentNeutral: neutral };
}

/** Keep a known gifting Moment (+ its occasion), else the neutral Zomaar. */
function keepOrNeutral(s, tax, patch) {
  const km = knownMoment(s);
  if (km && km !== SELF_MOMENT) return { ...patch, momentKey: km, momentNeutral: false, occasionKey: s.occasionKey ?? null };
  return { ...withMoment(patch, tax, NEUTRAL_MOMENT, true), occasionKey: null };
}

const relationship = (tax, key) => (has(tax?.relationships, key) ? key : null);

function forMyself(s, tax, patch) {
  return {
    ...withMoment(patch, tax, SELF_MOMENT, false),
    occasionKey: null,
    relationshipKey: relationship(tax, 'myself'),
    preferenceKeys: (patch.preferenceKeys ?? s.preferenceKeys ?? []).filter((k) => k !== 'together'),
  };
}

function forSomeoneElse(s, tax, patch) {
  return { ...keepOrNeutral(s, tax, patch), relationshipKey: relationship(tax, 'someone_else') ?? (s.relationshipKey !== 'myself' ? s.relationshipKey ?? null : null) };
}

/**
 * @param {object} s       current give3Store state
 * @param {object} tax     taxonomy3 payload ({ moments, preferences, relationships })
 * @param {{ questionId: 'Q01'|'Q02', option: string, recipient?: 'myself'|'someone_else'|'unknown', budgetBand?: string }} answer
 * @returns {{ patch: object, next: 'recipient'|'budget'|'results' } | null} null for an unknown question / option
 */
export function planShortcut(s, tax, { questionId, option, recipient, budgetBand } = {}) {
  if (!SHORTCUT_OPTIONS[questionId]?.includes(option)) return null;
  // Context that belonged to another entry (one Business, a Give Home occasion page, an opened Gift) never carries into this one.
  let patch = { selectedBusinessId: null, occasionPage: null, selectedGiftId: null, resultsCategoryId: null };
  const pref = (key) => (has(tax?.preferences, key) ? [key] : s.preferenceKeys ?? []);
  let next = 'results';

  if (option === 'together') {
    patch = keepOrNeutral(s, tax, { ...patch, preferenceKeys: pref('together') });
    if (s.relationshipKey === 'myself') patch.relationshipKey = null;
  } else if (option === 'me_time' || option === 'myself') {
    patch = forMyself(s, tax, patch);
  } else if (option === 'surprise' || option === 'someone_else') {
    patch = forSomeoneElse(s, tax, patch);
  } else if (option === 'experience') {
    patch = { ...patch, preferenceKeys: pref('experience') };
    const km = knownMoment(s);
    const who = recipient ?? (s.relationshipKey === 'myself' || km === SELF_MOMENT ? 'myself' : s.relationshipKey ? 'someone_else' : null);
    if (km && km !== SELF_MOMENT && who !== 'myself') patch = keepOrNeutral(s, tax, patch); // a known gifting occasion: recipient stays optional
    else if (who === 'myself') patch = forMyself(s, tax, patch);
    else if (who === 'someone_else') patch = forSomeoneElse(s, tax, patch);
    else if (who === 'unknown' || recipient === 'unknown') patch = keepOrNeutral(s, tax, patch);
    else next = 'recipient';
  }

  if (next === 'results') {
    if (budgetBand) {
      const b = budgetForBand(budgetBand);
      if (b) patch.budget = b;
    }
    if (!normalizeBudget(patch.budget ?? s.budget)) next = 'budget';
  }
  return { patch, next };
}
