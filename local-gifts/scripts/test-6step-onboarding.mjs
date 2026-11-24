import assert from 'assert';
import { resolveOnboardingTarget, resolveNextOnboardingStep, PAYOUT_DETAILS_ROUTE } from '../src/lib/auth/onboardingRoute.js';
// Note: OnboardingProgressTracker.jsx's resolveOnboardingStep can't be
// imported directly by plain Node — it's a real JSX/React component file
// (motion/react, 'use client'), not just a plain module. Verified
// separately via the Playwright browser test (real rendered DOM).

console.log('=== TESTING ROUTING/STEP LOGIC FOR THE ONBOARDING FLOW (payout AFTER approval) ===\n');
console.log('Payout details route:', PAYOUT_DETAILS_ROUTE, '\n');

let pass = 0;
function check(label, fn) {
  fn();
  pass++;
  console.log('✓', label);
}

// ── 1. draft/changes_required — Business → First Gift → Review, NO payout
//    step in this sequence (client's own confirmed required order: payout
//    is asked for AFTER admin approves Business+Gift, not before).
check('draft, only business done → forced to profile', () => {
  const t = resolveOnboardingTarget({
    status: 'draft', pathname: '/business/onboarding/review',
    readiness: { business_complete: true, gift_complete: false, gift_count: 0 },
  });
  assert.strictEqual(t, '/business/gifts/create/details');
});

check('draft, business + gift done → lands on Review directly, no payout step', () => {
  const t = resolveOnboardingTarget({
    status: 'draft', pathname: '/business/onboarding/review',
    readiness: { business_complete: true, gift_complete: true, gift_count: 1 },
  });
  assert.strictEqual(t, null);
});

check('draft, neutral landing, all done → lands on Review', () => {
  const t = resolveOnboardingTarget({
    status: 'draft', pathname: '/business',
    readiness: { business_complete: true, gift_complete: true, gift_count: 1 },
  });
  assert.strictEqual(t, '/business/onboarding/review');
});

check('draft, neutral landing on bare /business/gifts, gift done → allowed to stay (no payout step to forward to)', () => {
  const t = resolveOnboardingTarget({
    status: 'draft', pathname: '/business/gifts',
    readiness: { business_complete: true, gift_complete: true, gift_count: 1 },
  });
  assert.strictEqual(t, null);
});

check('changes_required, business incomplete → forced to profile', () => {
  const t = resolveOnboardingTarget({
    status: 'changes_required', pathname: '/business/onboarding/review',
    readiness: { business_complete: false, gift_complete: false, gift_count: 0 },
  });
  assert.strictEqual(t, '/business/more/profile');
});

check('changes_required, business done, neutral landing → forced to Review (admin note never skipped)', () => {
  const t = resolveOnboardingTarget({
    status: 'changes_required', pathname: '/business/gifts',
    readiness: { business_complete: true, gift_complete: false, gift_count: 0 },
  });
  assert.strictEqual(t, '/business/onboarding/review');
});

// ── 2. approved_awaiting_payment / paid_awaiting_activation — payout is
//    the REAL gate here now (the primary path, not a defensive fallback).
check('approved_awaiting_payment, payout not submitted → forced to payout-details', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: '/business/onboarding/activate',
    readiness: { payout_complete: false, payout_verification_status: 'missing' },
  });
  assert.strictEqual(t, PAYOUT_DETAILS_ROUTE);
});

check('approved_awaiting_payment, direct access to plan blocked when payout incomplete', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: '/business/activation/plan',
    readiness: { payout_complete: false, payout_verification_status: 'missing' },
  });
  assert.strictEqual(t, PAYOUT_DETAILS_ROUTE);
});

check('approved_awaiting_payment, already on payout-details, incomplete → allowed to stay', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: PAYOUT_DETAILS_ROUTE,
    readiness: { payout_complete: false, payout_verification_status: 'missing' },
  });
  assert.strictEqual(t, null);
});

check('approved_awaiting_payment, payout complete + pending_review → can access plan', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: '/business/activation/plan',
    readiness: { payout_complete: true, payout_verification_status: 'pending_review' },
  });
  assert.strictEqual(t, null);
});

check('approved_awaiting_payment, payout complete + verified → can access activate screen', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: '/business/onboarding/activate',
    readiness: { payout_complete: true, payout_verification_status: 'verified' },
  });
  assert.strictEqual(t, null);
});

// ── 3. NEW: admin-rejected payout forces the business back, even though
//    the fields are technically "present" (payout_complete stays true —
//    it's presence-based, not verification-based).
check('approved_awaiting_payment, payout COMPLETE but admin REJECTED it → forced back to payout-details', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: '/business/activation/plan',
    readiness: { payout_complete: true, payout_verification_status: 'rejected' },
  });
  assert.strictEqual(t, PAYOUT_DETAILS_ROUTE);
});

check('approved_awaiting_payment, rejected, already on payout-details → allowed to stay', () => {
  const t = resolveOnboardingTarget({
    status: 'approved_awaiting_payment', pathname: PAYOUT_DETAILS_ROUTE,
    readiness: { payout_complete: true, payout_verification_status: 'rejected' },
  });
  assert.strictEqual(t, null);
});

check('paid_awaiting_activation, payout REJECTED after payment → still forced back to payout-details (a late-discovered issue)', () => {
  const t = resolveOnboardingTarget({
    status: 'paid_awaiting_activation', pathname: '/business/onboarding/activate',
    readiness: { payout_complete: true, payout_verification_status: 'rejected' },
  });
  assert.strictEqual(t, PAYOUT_DETAILS_ROUTE);
});

check('paid_awaiting_activation, payout verified → lands on activate screen (waiting for Confirm Go Live)', () => {
  const t = resolveOnboardingTarget({
    status: 'paid_awaiting_activation', pathname: '/business/onboarding/activate',
    readiness: { payout_complete: true, payout_verification_status: 'verified' },
  });
  assert.strictEqual(t, null);
});

check('paid_awaiting_activation, payout not yet submitted (edge case) → still forced to payout-details, not activate', () => {
  const t = resolveOnboardingTarget({
    status: 'paid_awaiting_activation', pathname: '/business/onboarding/activate',
    readiness: { payout_complete: false, payout_verification_status: 'missing' },
  });
  assert.strictEqual(t, PAYOUT_DETAILS_ROUTE);
});

// ── 4. resolveNextOnboardingStep — the "Save and continue" answer now
//    finishes Business → Gift → Review only (no payout step in between).
check('resolveNextOnboardingStep: business incomplete → profile', () => {
  assert.strictEqual(resolveNextOnboardingStep({ businessComplete: false, giftComplete: false }), '/business/more/profile');
});
check('resolveNextOnboardingStep: business done, gift not → gift step', () => {
  assert.strictEqual(
    resolveNextOnboardingStep({ businessComplete: true, giftComplete: false, giftId: null, giftCount: 0 }),
    '/business/gifts/create/details'
  );
});
check('resolveNextOnboardingStep: both done → Review (no payout step)', () => {
  assert.strictEqual(resolveNextOnboardingStep({ businessComplete: true, giftComplete: true }), '/business/onboarding/review');
});

console.log(`\n=== ALL ${pass} ROUTING/STEP TESTS PASSED! ===`);
console.log('(OnboardingProgressTracker.jsx\'s resolveOnboardingStep is verified separately via the Playwright browser test.)');
