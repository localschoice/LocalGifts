/**
 * Onboarding Journey UX Refresh (2026-09-17) — the real, forced sequential
 * wizard the project owner asked for after reviewing the mockup: a
 * self-registering business must complete Business details, then First
 * Gift, then Review/Activate/Live, IN ORDER — no dashboard access at all
 * until `live`, no skipping ahead. This is the single source of truth for
 * "given this real onboarding_status + these real, backend-verified
 * completion flags, what's the ONE route this business is allowed to be
 * on right now" — AuthGuard.jsx calls this to redirect away from anywhere
 * else, so the rule can't drift between what the router allows and what
 * the tracker/checklist UI claims is true.
 *
 * Real, deliberate reuse over rebuilding: the Business-details and
 * First-Gift steps are NOT new pages — they're the exact same
 * `/business/more/profile` (real profile form + backend endpoint) and
 * `/business/gifts` + `/business/gifts/create/*` (the real 3-step Gift
 * wizard) this app already has, working, tested pages for. Rebuilding them
 * as separate onboarding-only forms would be a second implementation of
 * the same data/validation this project's own working style explicitly
 * warns against. `/business/onboarding/review` and `/business/onboarding/
 * activate` ARE new, real routes — no equivalent existed before (the old
 * design rendered an overlay instead of a real navigable page).
 *
 * @param {{status: string, pathname: string, readiness: {business_complete: boolean, gift_complete: boolean, gift_id: string|null, gift_count: number}|null, searchParams?: URLSearchParams}} args
 * @returns {string|null} a path to redirect to, or null if `pathname` is already the correct, allowed page
 */
/**
 * Where an incomplete Gift step should actually land — the shared answer
 * both `resolveOnboardingTarget` and `resolveNextOnboardingStep` reuse
 * (real, direct user bug fix, found live: "Flower It" ended up with 7
 * duplicate draft Gifts because this used to collapse "no Gift yet" and
 * "2+ Gifts already exist" into the identical case, always landing on a
 * BLANK `create/details` form — which, for the 2+ case, just created an
 * 8th duplicate instead of surfacing the ones that already needed
 * deleting). Three real, distinct cases now:
 *   - 0 Gifts → a blank `create/details` genuinely is correct, nothing
 *     to resume.
 *   - Exactly 1 → that Gift's own real detail page, with `?edit=1` so it
 *     auto-triggers the SAME real "Edit" button flow (loadForEdit +
 *     navigate into the wizard) on arrival — direct user request ("that
 *     step should be open in edit mode so i can edit only that"), one
 *     fewer tap than landing on the detail page and clicking Edit by
 *     hand.
 *   - 2+ → the Gifts LIST, where the duplicates are actually visible and
 *     deletable — never another blank create form, which would only add
 *     a ninth.
 *
 * @param {{gift_id: string|null, gift_count: number}|null} readiness
 * @returns {string}
 */
export function resolveGiftStepTarget(readiness) {
  const giftCount = readiness?.gift_count ?? 0;
  if (giftCount > 1) return '/business/gifts';
  if (readiness?.gift_id) return `/business/gifts/${readiness.gift_id}?edit=1`;
  return '/business/gifts/create/details';
}

// Critical Blocker #2 ("Bank/payout details are missing from Business
// Onboarding") — the one real payout-details route. RE-REVERTED, 2026-09-28:
// an earlier pass made this a pre-submission step (draft/changes_required,
// alongside Business + First Gift); the client's own real required order
// (confirmed directly with the project owner) is Business+Gift APPROVED BY
// ADMIN first, only THEN payout details, THEN plan payment — matching the
// brief's own literal sequence. So this is reached from exactly ONE real
// place now: `approved_awaiting_payment`, once admin has already approved
// (further down this function) — not during draft/changes_required at all.
export const PAYOUT_DETAILS_ROUTE = '/business/activation/payout-details';

// A3: the private Store Page preview. Not a step: it hangs off the current step and is reachable at every pre-live status once the server
// reports a saved first Gift (`store_preview_available`). Without that flag it falls through to the normal rules and redirects.
export const STORE_PREVIEW_ROUTE = '/business/store-preview';

// Mollie Connect (8 Dec 2026): the Payments page, where the business links its own Mollie account. Reachable from the Activate step
// (approved_awaiting_payment / paid_awaiting_activation) and the page Mollie sends the browser back to after linking.
export const MOLLIE_PAYMENTS_ROUTE = '/business/more/payments';

export function resolveOnboardingTarget({ status, pathname, readiness, searchParams, storePreviewAvailable = false }) {
  if (pathname === STORE_PREVIEW_ROUTE && storePreviewAvailable) return null;

  if (status === 'draft' || status === 'changes_required') {
    const businessComplete = readiness?.business_complete ?? false;
    const giftComplete = readiness?.gift_complete ?? false;
    const giftStepTarget = resolveGiftStepTarget(readiness);

    // Real, direct user bug fix — this used to only allow `/business/more/
    // profile` while `!businessComplete`, and `/business/gifts*` only while
    // `!giftComplete`. The MOMENT either step's real requirements were met,
    // that same page became "not allowed" and any further visit to it (the
    // Gift wizard's OWN "back" button between its rules/details/preview
    // steps included, once the draft Gift it was editing already satisfied
    // `validateGiftForPublish`) bounced the merchant straight to Review —
    // a real, reported dead end ("I am not able to go to prev step"),
    // forward-only with no way back to fix something already marked done.
    // Fixed: going BACK to an earlier, ALREADY-REACHED step (complete or
    // not) is always allowed — only skipping AHEAD to a step not yet
    // reached is blocked. "Already reached" for `changes_required` means
    // ANY point (Business/Gift were both done once, or this wouldn't be
    // `changes_required` at all — see below); for `draft`, only up to
    // wherever `businessComplete`/`giftComplete` have actually gotten.
    if (pathname === '/business/more/profile') return null;
    if (pathname !== '/business/gifts' && pathname.startsWith('/business/gifts')) {
      // A SPECIFIC sub-path (the wizard, an existing Gift's own detail
      // page) — freely revisitable once Business is done, regardless of
      // Gift's own completeness.
      return businessComplete ? null : '/business/more/profile';
    }

    if (status === 'changes_required') {
      // Real, direct user report ("if i am asked to review details i
      // should be taken to the page where i see the message the review
      // page always") — `changes_required` ONLY ever happens after a
      // real admin review left real feedback (`changes_requested_note`);
      // this used to fall through to the SAME "land on whichever step is
      // next" logic `draft` uses, driven purely by the mechanical
      // `giftComplete` validator flag — so if that flag happened to be
      // false (the exact case that triggered the review in the first
      // place, e.g. a title with a stray full stop the automated
      // validator ALSO happens to reject), the merchant got redirected
      // straight into editing and never actually saw the review page/the
      // admin's message at all. The review page (with the note + "Update
      // business/Gift details" links, see OnboardingStatusScreen.jsx) is
      // now ALWAYS the real landing spot for this status — an explicit
      // visit to Business/a specific Gift sub-path (via those links, or
      // typed directly) still works freely per the rule above; only the
      // bare `/business/gifts` list and any other neutral path default
      // back to Review, not straight into editing.
      if (!businessComplete) return '/business/more/profile';
      // Real bug fix, found live TWICE in a row: an earlier version of
      // this rule let ANY landing on the bare Gifts list through
      // whenever `gift_count > 1` (duplicates existed) — needed so the
      // Review page's own "Update Gift details" link could reach the
      // list for cleanup, but that ALSO accidentally let a completely
      // NEUTRAL landing (opening the app fresh — `/` → `/business` →
      // `/business/page.js`'s own unconditional `redirect('/business/
      // gifts')`, unrelated to onboarding) bypass "always show Review
      // first" the moment duplicates happened to exist — reported live
      // ("i start at http://localhost:3000/ ... it took me to .../
      // business/gifts not the review page"). Pathname alone can't tell
      // "explicit click from Review" apart from "passed through here on
      // the way in" — both are the identical URL. Fixed with an explicit
      // marker instead: the Review page's own link is the ONLY thing
      // that ever sets `?cleanup=1`, so only THAT click bypasses Review;
      // every other arrival at `/business/gifts`, however it got there,
      // still lands on Review first, exactly as before.
      if (pathname === '/business/gifts' && searchParams?.get('cleanup') === '1') return null;
      return pathname === '/business/onboarding/review' ? null : '/business/onboarding/review';
    }

    // `draft` — genuine first-time sequential completion (nothing to
    // "review" yet), land on whichever step is actually next. Still
    // compares against the current `pathname` — `/business/onboarding/
    // review` itself falls through to here once both steps are complete,
    // and without this check it would compute itself as "the target" and
    // redirect to itself forever (AuthGuard treats a non-null target as
    // "redirect in flight," so this would show a permanent loading
    // spinner instead of the real page).
    if (pathname === '/business/gifts') {
      if (!businessComplete) return '/business/more/profile';
      // `giftStepTarget` itself resolves to `/business/gifts` when
      // duplicates exist (`resolveGiftStepTarget`'s own `gift_count > 1`
      // case) — already ON that exact page, so it must return null
      // (allowed), not the string, or AuthGuard treats a truthy value as
      // "redirect still in flight" and gets stuck on a permanent loading
      // state instead of ever rendering the real list.
      if (giftStepTarget === pathname) return null;
      return giftComplete ? null : giftStepTarget;
    }
    const next = !businessComplete ? '/business/more/profile' : !giftComplete ? giftStepTarget : '/business/onboarding/review';
    return pathname === next ? null : next;
  }
  if (status === 'in_review' || status === 'rejected') {
    return pathname === '/business/onboarding/review' ? null : '/business/onboarding/review';
  }
  // Critical Blocker #2 — the real payout gate. Business + first Gift are
  // ALREADY approved by the time either of these two statuses is reached,
  // so payout details are asked for HERE, not before submission (see this
  // function's own header comment for the reverted order). `needsAttention`
  // covers two real cases the same way: nothing submitted yet
  // (`payout_complete === false`), or an admin explicitly rejected what WAS
  // submitted (`payout_verification_status === 'rejected'` — a real IBAN
  // typo/name mismatch an admin caught) — either way, the business must land
  // back on this exact page, not proceed to payment/Go Live.
  if (status === 'approved_awaiting_payment' || status === 'paid_awaiting_activation') {
    if (pathname === MOLLIE_PAYMENTS_ROUTE) return null;
    const payoutComplete = readiness?.payout_complete ?? false;
    const payoutRejected = readiness?.payout_verification_status === 'rejected';
    const payoutNeedsAttention = !payoutComplete || payoutRejected;

    if (payoutNeedsAttention) {
      if (pathname === PAYOUT_DETAILS_ROUTE) return null;
      return PAYOUT_DETAILS_ROUTE;
    }
    if (status === 'approved_awaiting_payment') {
      // Payout details complete and not rejected — merchant can proceed to
      // plan payment (/business/activation/plan) or view the activate screen.
      if (pathname.startsWith('/business/activation')) return null;
      return pathname === '/business/onboarding/activate' ? null : '/business/onboarding/activate';
    }
    // paid_awaiting_activation — already paid, payout is fine, nothing left
    // for the business to do but wait for admin's Confirm Go Live.
    return pathname === '/business/onboarding/activate' ? null : '/business/onboarding/activate';
  }
  return null; // 'live' (or an unrecognized status) — no forced route.
}

/**
 * What an explicit "Save and continue" action (Business step's own save
 * handler, or the Gift wizard's own) should navigate to next — ALWAYS the
 * real sequential "what's still not done" answer (the existing Gift's own
 * edit page if it isn't complete yet, Review once both genuinely are),
 * regardless of `changes_required`'s own "always default to Review" rule
 * in `resolveOnboardingTarget` above.
 *
 * Direct user report, real distinction: that "always Review" rule is
 * correct for how AuthGuard treats a NEUTRAL, unprompted landing (opening
 * the app fresh, typing a bare URL) — it exists so the admin's message is
 * never silently skipped just because the mechanical Gift-validity flag
 * happens to already read false. But a merchant who just fixed Business
 * and hit "Save and continue" has taken a real, deliberate action — if
 * the Gift ALSO still needs attention (a genuinely separate, real case:
 * the admin's note could have been about either, or both), sending them
 * straight to Review here would skip past that ("but we have to ensure we
 * have first gift... else we will miss that" — the merchant's own words).
 * So the explicit continue action always finishes the sequence first;
 * only a neutral re-landing forces the review message.
 *
 * Real bug fix, found live ("Flower It" ended up with 7 duplicate draft
 * Gifts): reuses the SAME `resolveGiftStepTarget` `resolveOnboardingTarget`
 * uses (previously this had its own separate, simpler
 * `giftId ? ... : create/details` logic with no "2+ duplicates already
 * exist" case — the exact gap that let repeated redirects through this
 * exact function keep creating more of them).
 *
 * @param {{businessComplete: boolean, giftComplete: boolean, giftId: string|null, giftCount?: number}} args
 * @returns {string}
 */
export function resolveNextOnboardingStep({ businessComplete, giftComplete, giftId, giftCount }) {
  if (!businessComplete) return '/business/more/profile';
  if (!giftComplete) return resolveGiftStepTarget({ gift_id: giftId, gift_count: giftCount });
  return '/business/onboarding/review';
}

/**
 * Whether the CURRENT route (already resolved as allowed by
 * `resolveOnboardingTarget` returning null) is one of the two REUSED real
 * app pages (profile / gift wizard) rather than a new dedicated onboarding
 * route — those two need a slim tracker header wrapped around their own
 * real page content; the two new dedicated routes render their own full
 * `OnboardingStatusScreen` instead of `children` entirely.
 */
export function isReusedOnboardingStepRoute(pathname) {
  return pathname === '/business/more/profile' || pathname.startsWith('/business/gifts');
}
