/**
 * "Ended" (spec §6.5, rule 30) is a COMPUTED state, never a stored
 * `gifts.status` value — the real backend only stores `draft` | `published`
 * | `paused` (confirmed directly against `BACKEND/constants/localgifts.js:
 * GIFT_STATUS` and the live `gifts` table schema; no fourth value exists
 * anywhere). This file is the one place that derivation logic lives —
 * every screen that needs to know "is this gift Ended" imports `isEnded()`
 * from here rather than re-deriving the rule inline.
 *
 * Investigated per the task brief's own instruction: does any backend
 * endpoint assume `status` is exhaustive of draft/published/paused in a
 * way a 4th value would break? Checked `getDashboard`
 * (services/business.lg.service.js) and every other `gifts.status` read —
 * every one filters on a SPECIFIC value (`.eq('status', GIFT_STATUS.
 * PUBLISHED)`, etc.), none switches/enumerates over "all possible
 * statuses". A stored "ended" value is not needed for anything found —
 * confirming a derived, read-only state is the correct, complete model,
 * not a stopgap. No `PATCH .../end` endpoint exists, and none should be
 * built — rule 31 ("pausing or ending never invalidates paid Gifts") means
 * "Ended" only ever affects whether NEW sales are allowed, which is
 * already fully computed from `end_date`/`quantity_limit`/`quantity_sold` —
 * the exact three fields this function reads.
 */

/**
 * @param {{ status: string, end_date: string|null, quantity_limit: number|null, quantity_sold: number }} gift
 * @returns {boolean}
 */
export function isEnded(gift) {
  if (gift.status !== 'published') return false;
  const pastCutoff = !!gift.end_date && new Date(gift.end_date) < new Date();
  const limitReached = gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit;
  return pastCutoff || limitReached;
}

/**
 * The Gifts list's 4-tab filter (spec rule 26). "published" here means
 * "published AND NOT ended" — Active is genuinely still sellable, not just
 * carrying the raw `published` status value.
 */
export function giftTab(gift) {
  // Task 1/2 (18 Nov 2026): a draft the business submitted (its latest review request is pending) is "In beoordeling", not a draft.
  if (gift.status === 'draft' && gift.review_request?.status === 'pending') return 'review';
  if (gift.status === 'draft') return 'drafts';
  if (gift.status === 'paused') return 'paused';
  if (gift.status === 'published') return isEnded(gift) ? 'ended' : 'active';
  return 'active';
}

/**
 * Tab counts (rule 26 — "show counts from the API" for the 3 real
 * statuses; Ended's count is necessarily client-derived, computed here
 * from the same already-fetched list rather than a second API round-trip
 * — the full gift list for one location is small enough that this is a
 * a cheap client-side pass, not a real cost).
 */
export function computeTabCounts(gifts) {
  const counts = { active: 0, drafts: 0, review: 0, paused: 0, ended: 0 };
  for (const gift of gifts) counts[giftTab(gift)]++;
  return counts;
}

export function filterByTab(gifts, tab) {
  return gifts.filter((g) => giftTab(g) === tab);
}
