'use client';

/**
 * Onboarding Journey UX Refresh (2026-09-17) — the persistent 5-step
 * progress header from the client's mockup ("LG - Business Onboarding —
 * Final UX/UI Direction"): Business → First Gift → Review → Activate →
 * Live. Completed steps show a check, the current step is highlighted
 * (with a per-status variant — in-progress/needs-attention/error), future
 * steps stay inactive.
 *
 * Real correction (same day): this used to derive the current step purely
 * from `onboarding_status`, which only works for the 5 post-submission
 * statuses — it can't tell "business details still incomplete" apart from
 * "first Gift still incomplete" within `draft`/`changes_required`, both of
 * which are the SAME raw status. The project owner's own review of the
 * mockup made clear this needs to be a real forced, sequential wizard
 * (Business must be complete before First Gift, First Gift before Review),
 * not a single banner — so `resolveOnboardingStep` below takes the real,
 * backend-verified `business_complete`/`gift_complete` flags
 * (`GET /api/business/me`'s new `onboarding_readiness`, computed server-side
 * by the exact same validators `submitForReview` itself enforces — see
 * `business.onboarding.service.js:getOnboardingReadiness`) to resolve which
 * of the 5 steps is actually current, instead of guessing.
 */
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Check, Loader2, AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Onboarding Journey UX Refresh (2026-09-17) — direct user report ("I am
// not able to go to prev step"), part 2: `resolveOnboardingTarget` was
// fixed to ALLOW going back to an already-completed step, but nothing in
// the UI actually offered a way to DO that — no back button anywhere
// links Business ↔ First Gift. The tracker is the one thing shown on
// every onboarding screen, so its own completed steps are the natural,
// already-visible place for this: `getStepHref(step)` (optional) lets a
// caller make a COMPLETED step a real link. Only wired up where going
// back is actually allowed (AuthGuard.jsx's reused-step-route header,
// during `draft`/`changes_required`) — left undefined on
// OnboardingStatusScreen's own tracker (in_review/rejected/approved/paid),
// where `resolveOnboardingTarget` does NOT allow revisiting those pages,
// so a link there would just bounce right back.
const DEFAULT_GET_STEP_HREF = () => null;

// Critical Blocker #2 ("Bank/payout details are missing from Business
// Onboarding") — RE-REVERTED, 2026-09-28: payout_details sits AFTER review
// again. An earlier pass moved it before review (captured alongside
// Business + First Gift, pre-submission); the client's own real required
// order (confirmed directly with the project owner) is Business+Gift
// APPROVED first, only THEN payout details, THEN plan payment.
const STEPS = ['business', 'first_gift', 'review', 'payout_details', 'activate', 'live'];

// Step labels are resolved via `t()` at render time (STEP_LABEL_KEYS maps
// each step to its dictionary key + English fallback) — see
// `src/lib/i18n/business/onboarding.js`'s `onboarding.tracker.step*` keys,
// relocated here with the exact same en/nl mapping this object previously
// hardcoded (double-checked: 'activate' -> en 'Activate' / nl 'Live gaan',
// not swapped).
const STEP_LABEL_KEYS = {
  business: ['w05.nav.business', 'Business'],
  first_gift: ['w05.nav.first_gift', 'First Gift'],
  review: ['w05.nav.review', 'Review'],
  payout_details: ['w05.nav.payout', 'Payouts'],
  activate: ['w05.nav.go_live', 'Go live'],
  live: ['w05.nav.live', 'Live'],
};

/**
 * Resolves the real current step + completed-steps + visual variant from
 * live data — the single source of truth every caller (AuthGuard's step
 * gating, this tracker, the step pages themselves) uses, so the "which
 * step are we on" answer can never drift between the router and the UI.
 *
 * @param {{status: string, businessComplete?: boolean, giftComplete?: boolean, payoutComplete?: boolean, payoutRejected?: boolean}} args
 * @returns {{current: string|null, completed: string[], variant: string|null}}
 */
export function resolveOnboardingStep({ status, businessComplete = false, giftComplete = false, payoutComplete = false, payoutRejected = false }) {
  if (status === 'live') {
    return { current: null, completed: STEPS, variant: null };
  }
  if (status === 'draft' || status === 'changes_required') {
    const attention = status === 'changes_required' ? 'attention' : 'default';
    const completed = [];
    if (businessComplete) completed.push('business');
    if (giftComplete) completed.push('first_gift');
    if (!businessComplete) return { current: 'business', completed, variant: attention };
    if (!giftComplete) return { current: 'first_gift', completed, variant: attention };
    return { current: 'review', completed, variant: attention };
  }
  if (status === 'in_review') return { current: 'review', completed: ['business', 'first_gift'], variant: 'progress' };
  if (status === 'rejected') return { current: 'review', completed: ['business', 'first_gift'], variant: 'error' };
  // Critical Blocker #2 — payout details are asked for HERE, after Business
  // + first Gift are already approved (`review` is always complete by this
  // point). `payoutRejected` (an admin explicitly sent bank details back for
  // correction — see PayoutDetailsForm.jsx) gets its own 'attention' variant
  // on the payout dot, same visual language `changes_required` already uses
  // for the review step, rather than a plain "not done yet" default circle.
  if (status === 'approved_awaiting_payment') {
    if (!payoutComplete || payoutRejected) {
      return { current: 'payout_details', completed: ['business', 'first_gift', 'review'], variant: payoutRejected ? 'attention' : 'default' };
    }
    return { current: 'activate', completed: ['business', 'first_gift', 'review', 'payout_details'], variant: 'default' };
  }
  if (status === 'paid_awaiting_activation') {
    if (!payoutComplete || payoutRejected) {
      return { current: 'payout_details', completed: ['business', 'first_gift', 'review'], variant: payoutRejected ? 'attention' : 'default' };
    }
    return { current: 'activate', completed: ['business', 'first_gift', 'review', 'payout_details'], variant: 'progress' };
  }
  return { current: null, completed: [], variant: null };
}

// `translate`: registration and email verification (W05 S01/S02) run in the customer app before a business session exists, so their
// header passes the customer provider's `t` here instead of relying on the business one.
export function OnboardingProgressTracker({ current, completed, variant, className = 'mx-auto w-full max-w-lg px-6 pt-6', getStepHref = DEFAULT_GET_STEP_HREF, translate }) {
  // Switched to the real `useBusinessLocalization()` hook (preferred per
  // this task's own instructions) instead of the `locale` prop this
  // component used to receive from its callers — `partners.locale` (the
  // same cached `['business-session']` query the hook already reads) is
  // the authoritative source everywhere else in the dashboard now. Any
  // caller still passing a `locale` prop (none left in this component's
  // own scope) simply has it ignored, which is harmless.
  const { t: businessT } = useBusinessLocalization();
  const t = translate ?? businessT;

  // Direct user request ("when the page loads... start from the
  // beginning, mark each complete, and reach to where we are in a nice
  // animated way") — a one-time intro "replay" on mount: instead of
  // rendering the real current/completed state cold, sequentially reveal
  // each step as completed (with the same line-fill + bounce this tracker
  // already uses for a REAL transition) until reaching the real current
  // step. Purely a visual reveal — `current`/`completed`/`variant` (the
  // real data from the caller) never change because of this, only how
  // much of it is shown at any given instant.
  //
  // `targetIndex` is the index this animation walks up to: the real
  // current step's index, or (when `current` is null — i.e. `live`, every
  // step already done) the last step, so the final "Live" dot also plays
  // its own arrival beat instead of appearing pre-checked.
  // `revealCount` counts how many steps, from the start, have been
  // revealed as complete so far — a step's connecting line and checkmark
  // share this exact same gate (`i < revealCount`), which is what keeps
  // the line-fill and the checkmark's bounce arriving together, in order.
  const targetIndex = current ? STEPS.indexOf(current) : STEPS.length - 1;
  const targetRevealCount = current ? targetIndex : STEPS.length;
  const [revealCount, setRevealCount] = useState(0);

  useEffect(() => {
    if (revealCount >= targetRevealCount) return undefined;
    // Slightly faster than the 450ms bounce / 500ms line-fill each step's
    // own animation runs — successive steps arrive while the previous
    // one's animation is still finishing, reading as one continuous
    // cascade rather than a strict one-at-a-time queue.
    const timer = setTimeout(() => setRevealCount((n) => n + 1), 120); // client 17 Dec: reach the real stage quickly (under 1 s)
    return () => clearTimeout(timer);
  }, [revealCount, targetRevealCount]);

  return (
    <nav aria-label={t('onboarding.tracker.ariaLabel', 'Onboarding progress')} className={cn('overflow-x-clip', className)}>
      {/* pb-6 reserves room for the labels below each dot (allowing 2-line wraps on narrow mobile) */}
      <ol className="flex items-center justify-between pb-6 sm:pb-5">
        {STEPS.map((step, i) => {
          // Real completion (from the caller's props) still governs
          // whether a step is actually clickable — the intro animation
          // above only delays how a step LOOKS, never what it does.
          const isReallyCompleted = completed.includes(step);
          const href = isReallyCompleted && current !== step ? getStepHref(step) : null;
          const StepWrapper = href ? Link : 'div';

          // Visual state for this render, gated by the reveal animation.
          const isRevealedComplete = i < revealCount;
          const isRevealedCurrent = current !== null && i === targetIndex && revealCount >= targetRevealCount;
          const showLabelActive = isRevealedComplete || isRevealedCurrent;

          // Direct user request ("the progress line should not have gap
          // they should touch circles... the line fill from left to
          // right") — a real filled overlay (not just a color swap) that
          // scales in from `scaleX(0)` to `scaleX(1)` with a left
          // transform-origin. Now driven by the same `revealCount` gate as
          // the dots themselves, so the line into a step fills exactly
          // when that step's own dot arrives — during the intro replay
          // AND on a real later transition alike (a transition just jumps
          // `targetRevealCount`, which resumes this same effect forward).
          const nextFilled = i < STEPS.length - 1 && i + 1 <= revealCount;

          return (
            <li key={step} data-step={step} data-state={isRevealedComplete ? 'complete' : isRevealedCurrent ? 'current' : 'upcoming'} aria-current={isRevealedCurrent ? 'step' : undefined} className="flex flex-1 items-center last:flex-none">
              {/* Direct user report ("the lines are still not fully merging
                  within the circle") — root cause: this column's width used
                  to be driven by the LABEL text below the dot (e.g. "First
                  Gift" is wider than the 28px dot), so the dot sat centered
                  inside a wider box and the connector line — a sibling
                  starting at that box's edge, not the dot's own edge — left
                  a visible gap on both sides proportional to how much wider
                  the label was than the dot. Fixed by pinning this column to
                  exactly the dot's own width (`w-7` = `size-7`) and floating
                  the label absolutely below it, so the label's text width no
                  longer participates in the flex layout at all — the line
                  now always starts exactly at the dot's real edge. */}
              <StepWrapper {...(href ? { href } : {})} className={cn('relative flex w-7 flex-col items-center', href && 'cursor-pointer transition-opacity hover:opacity-70')}>
                <StepDot
                  key={`${step}-${isRevealedComplete}-${isRevealedCurrent}-${variant}`}
                  completed={isRevealedComplete}
                  current={isRevealedCurrent}
                  variant={isRevealedCurrent ? variant : null}
                  index={i + 1}
                  bounce
                />
                <span
                  className={cn(
                    'absolute top-full mt-1.5 text-[9px] sm:text-[10px] font-medium leading-tight text-center',
                    i === 0
                      ? 'left-0 translate-x-0 text-left'
                      : i === STEPS.length - 1
                      ? 'right-0 left-auto translate-x-0 text-right'
                      : 'left-1/2 -translate-x-1/2',
                    'max-w-[58px] sm:max-w-none sm:whitespace-nowrap',
                    showLabelActive ? 'text-foreground' : 'text-muted-foreground/60'
                  )}
                >
                  {t(...STEP_LABEL_KEYS[step])}
                </span>
              </StepWrapper>
              {i < STEPS.length - 1 && (
                <div className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-border">
                  {/* motion.dev, direct user request (2026-09-22) — was a
                      Tailwind `scale-x-*` class swap + CSS
                      `transition-transform`; real motion.dev animation now,
                      identical timing/easing (500ms ease-out) to what was
                      already tuned and verified here. */}
                  <motion.div
                    className="absolute inset-0 origin-left rounded-full bg-primary"
                    initial={false}
                    animate={{ scaleX: nextFilled ? 1 : 0 }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// motion.dev, direct user request (2026-09-22) — was the CSS
// `.animate-step-bounce-in` keyframe (`globals.css`: scale 0.6 → 1.15 →
// 0.95 → 1 over 0.45s, cubic-bezier(0.34, 1.56, 0.64, 1)); reproduced here
// exactly (same keyframe scale values, same duration, same overshoot
// easing curve) as a real motion.dev animation instead of a CSS class, so
// this component's bounce is driven the same way every other animation in
// this codebase now is.
const BOUNCE_IN = {
  initial: { scale: 0.6 },
  animate: { scale: [0.6, 1.15, 0.95, 1] },
  transition: { duration: 0.45, times: [0, 0.6, 0.8, 1], ease: [0.34, 1.56, 0.64, 1] },
};

function StepDot({ completed, current, variant, index, bounce = false }) {
  // A dot bounces whenever it just ARRIVED at whatever state it's now
  // rendering — the checkmark included (real direct request: "mark each
  // complete... in a nice animated way" during the intro reveal). The
  // parent only ever remounts this component (via its `key`, which
  // encodes completed/current/variant) at the exact moment a dot's real
  // visual state changes, so `bounce` playing unconditionally here still
  // means "once, on arrival" — never a repeat on an unrelated re-render.
  const bounceProps = bounce ? BOUNCE_IN : {};

  if (completed && !current) {
    return (
      <motion.div {...bounceProps} className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Check className="size-4" aria-hidden="true" />
      </motion.div>
    );
  }

  if (current) {
    if (variant === 'error') {
      return (
        <motion.div {...bounceProps} className="flex size-7 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
          <X className="size-4" aria-hidden="true" />
        </motion.div>
      );
    }
    if (variant === 'attention') {
      return (
        <motion.div {...bounceProps} className="flex size-7 items-center justify-center rounded-full bg-amber-500 text-white">
          <AlertTriangle className="size-3.5" aria-hidden="true" />
        </motion.div>
      );
    }
    if (variant === 'progress') {
      return (
        <motion.div {...bounceProps} className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        </motion.div>
      );
    }
    // 'default' — reached, still awaiting the business's own next action.
    return (
      <motion.div {...bounceProps} className="flex size-7 items-center justify-center rounded-full border-2 border-primary bg-primary/10 text-xs font-bold text-primary">
        {index}
      </motion.div>
    );
  }

  return (
    <div className="flex size-7 items-center justify-center rounded-full border-2 border-border bg-background text-xs font-bold text-muted-foreground/50">
      {index}
    </div>
  );
}
